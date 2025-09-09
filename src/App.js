import React, { useState, useRef } from "react";
import "./App.css";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

function App() {
  const [file, setFile] = useState(null);
  const [channels, setChannels] = useState([]);
  const [signals, setSignals] = useState({});
  const [brainState, setBrainState] = useState("Not Started");
  const [leftRight, setLeftRight] = useState([0, 0]);
  const [metrics, setMetrics] = useState({ focus: 0, stress: 0, health: 0 });
  const [epochLosses, setEpochLosses] = useState([]);

  // NEW: track channel count
  const [uploadedChannelsCount, setUploadedChannelsCount] = useState(0);

  const wsRef = useRef(null);

  const handleFileChange = (e) => setFile(e.target.files[0]);

  // Upload EDF file
  const handleUpload = async () => {
    if (!file) return alert("Please select a file first");
    const formData = new FormData();
    formData.append("file", file);

    try {
      const response = await fetch("https://quantum-bci-backend.onrender.com/upload", {
        method: "POST",
        body: formData,
      });
      const result = await response.json();

      if (result.error) {
        alert(result.error);
        return;
      }

      setChannels(result.channels || []);
      setUploadedChannelsCount((result.channels || []).length || 0);
      setBrainState(result.brain_state || "Not Started");

      alert(`Upload successful — ${(result.channels || []).length} channels loaded`);
    } catch (err) {
      console.error("Upload error:", err);
      alert("Upload failed — see console for details.");
    }
  };

  // Start WebSocket stream
  const startStream = () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      console.log("Stream already running");
      return;
    }

    wsRef.current = new WebSocket("wss://quantum-bci-backend.onrender.com/ws/stream");

    wsRef.current.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.error) return;

        console.log("WS chunk received:", {
          channelsLen: (data.channels || []).length,
          signalsLen: (data.signals || []).length,
          firstSignalLen: (data.signals && data.signals[0]) ? data.signals[0].length : 0,
          leftRightRaw: data.left_right,
          brainState: data.brain_state,
        });

        setBrainState(data.brain_state || "Streaming");
        setLeftRight(data.left_right || [0, 0]);
        setMetrics(data.metrics || { focus: 0, stress: 0, health: 0 });
        setEpochLosses(data.epoch_losses || []);

        setSignals((prevSignals) => {
          const updatedSignals = { ...prevSignals };
          (data.channels || []).forEach((ch, idx) => {
            const chunk = (data.signals[idx] || []).map((val, i) => ({
              x: prevSignals[ch] ? prevSignals[ch].length + i : i,
              y: val,
            }));
            updatedSignals[ch] = [...(prevSignals[ch] || []), ...chunk].slice(-200);
          });
          return updatedSignals;
        });

      } catch (err) {
        console.error("WS message parse/update error:", err, "raw:", event.data);
      }
    };

    wsRef.current.onclose = () => {
      console.log("Stream closed");
      wsRef.current = null; // reset to prevent auto-reconnect
    };
  };

  // Stop WebSocket stream
  const stopStream = () => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null; // important reset
    }
    setBrainState("Stopped");
  };

  // Download PDF
  const downloadPDF = async () => {
    try {
      const res = await fetch("https://quantum-bci-backend.onrender.com/download_pdf");
      if (!res.ok) {
        const txt = await res.text();
        console.warn("PDF download failed:", res.status, txt);
        alert("PDF not available yet. Please stream some data first and try again.");
        return;
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "bci_session_report.pdf";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Download PDF error:", err);
      alert("Could not download PDF — check backend and try again.");
    }
  };

  return (
    <div className="App">
      <header className="app-header">
        <h2>🧠 Real-Time BCI Prediction</h2>
        <div className="hamburger">
          ☰
          <div className="menu">
            <button onClick={downloadPDF}>Download PDF Report</button>
          </div>
        </div>
      </header>

      <div className="controls">
        <input type="file" accept=".edf" onChange={handleFileChange} />
        <button onClick={handleUpload}>Upload</button>
        <button onClick={startStream}>Start Stream</button>
        <button onClick={stopStream}>Stop</button>

        {/* uploaded channels status */}
        <div style={{ marginTop: 8, color: "#ddd", fontSize: 13 }}>
          {uploadedChannelsCount > 0 ? (
            <>Channels loaded: <strong>{uploadedChannelsCount}</strong></>
          ) : (
            <>No file uploaded yet</>
          )}
        </div>
      </div>

      <div className="dashboard">
        {/* Brain State */}
        <div className="card brain-state">
          <h3>{brainState}</h3>
        </div>

        {/* Left / Right */}
        <div className="card">
          <h4>Left / Right</h4>
          <div className="lr-table">
            <div className="lr-box left">
              {Math.round(leftRight[0] * 1000000)} {/* µV scale */}
            </div>
            <div className="lr-box right">
              {Math.round(leftRight[1] * 1000000)} {/* µV scale */}
            </div>
          </div>
        </div>

        {/* Brain Metrics */}
        <div className="card">
          <h4>Brain Metrics</h4>
          <div className="progress">
            <div
              className="progress-bar focus"
              style={{ width: `${metrics.focus}%` }}
            >
              Focus {metrics.focus}%
            </div>
          </div>
          <div className="progress">
            <div
              className="progress-bar stress"
              style={{ width: `${metrics.stress}%` }}
            >
              Stress {metrics.stress}%
            </div>
          </div>
          <div className="progress">
            <div
              className="progress-bar health"
              style={{ width: `${metrics.health}%` }}
            >
              Health {metrics.health}%
            </div>
          </div>
        </div>

        {/* Epoch Losses */}
        <div className="card">
          <h4>Epoch Losses</h4>
          <ResponsiveContainer width="100%" height={150}>
            <LineChart
              data={epochLosses.map((loss, i) => ({ epoch: i + 1, loss }))}
            >
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="epoch" />
              <YAxis />
              <Tooltip />
              <Line
                type="monotone"
                dataKey="loss"
                stroke="#FF0000"
                strokeWidth={2}
                dot
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* EEG Signals */}
      <div className="signals">
        {channels.map((ch) => (
          <div key={ch} className="signal-chart">
            <h4>{ch}</h4>
            <ResponsiveContainer width="100%" height={120}>
              <LineChart data={signals[ch]}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="x" hide />
                <YAxis />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="y"
                  stroke="#00C49F"
                  strokeWidth={1.5}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ))}
      </div>
    </div>
  );
}

export default App;
