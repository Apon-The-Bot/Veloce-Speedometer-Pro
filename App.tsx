
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { SpeedUnit, LocationState, TimeFormat, convertFromMS, getUnitMax, haversineDistance } from './types';
import { Speedometer } from './components/Speedometer';
import { StatsPanel } from './components/StatsPanel';
import { SettingsDrawer } from './components/SettingsDrawer';
import { Header } from './components/Header';
import { Compass } from './components/Compass';
import { MiniMap } from './components/MiniMap';
import { Maximize2, Minimize2, Settings, RefreshCcw, AlertTriangle, Map as MapIcon } from 'lucide-react';

export const App: React.FC = () => {
  // --- States ---
  const [speedMS, setSpeedMS] = useState<number>(0);
  const [unit, setUnit] = useState<SpeedUnit>(SpeedUnit.KMH);
  const [activeUnits, setActiveUnits] = useState<SpeedUnit[]>([SpeedUnit.KMH, SpeedUnit.MPH, SpeedUnit.MS]);
  const [timeFormat, setTimeFormat] = useState<TimeFormat>(TimeFormat.H12_SEC);
  const [maxSpeedMS, setMaxSpeedMS] = useState<number>(0);
  const [avgSpeedMS, setAvgSpeedMS] = useState<number>(0);
  const [heading, setHeading] = useState<number>(0);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [currentPos, setCurrentPos] = useState<{lat: number | null, lng: number | null}>({lat: null, lng: null});
  const [speedLimit, setSpeedLimit] = useState<number>(100);
  const [isAlertActive, setIsAlertActive] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showMap, setShowMap] = useState(true);
  const [destination, setDestination] = useState<{lat: number, lng: number} | null>(null);

  // --- Refs ---
  const lastLocation = useRef<LocationState | null>(null);
  const speedBuffer = useRef<number[]>([]);
  const internalHeading = useRef(0);
  const totalDistance = useRef(0);
  const totalTime = useRef(0);
  const alertPlayed = useRef(false);
  const audioCtx = useRef<AudioContext | null>(null);

  const updateHeadingSmoothly = (newHeading: number) => {
    if (newHeading === null || isNaN(newHeading)) return;
    let current = internalHeading.current;
    let target = newHeading;
    let diff = target - (current % 360);
    
    if (diff > 180) diff -= 360;
    if (diff < -180) diff += 360;
    
    internalHeading.current += diff;
    setHeading(internalHeading.current);
  };

  const playAlertSound = useCallback(() => {
    try {
      if (!audioCtx.current) {
        const AudioContextClass = (window as any).AudioContext || (window as any).webkitAudioContext;
        if (AudioContextClass) audioCtx.current = new AudioContextClass();
      }
      if (audioCtx.current && audioCtx.current.state !== 'suspended') {
        const osc = audioCtx.current.createOscillator();
        const gain = audioCtx.current.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(880, audioCtx.current.currentTime);
        gain.gain.setValueAtTime(0.1, audioCtx.current.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.current.currentTime + 0.5);
        osc.connect(gain);
        gain.connect(audioCtx.current.destination);
        osc.start();
        osc.stop(audioCtx.current.currentTime + 0.5);
      }
    } catch (e) {
      console.warn("Audio alert failed", e);
    }
  }, []);

  const handleLocationUpdate = useCallback((position: GeolocationPosition) => {
    const { latitude, longitude, speed, heading: gpsHeading, accuracy: gpsAccuracy } = position.coords;
    const timestamp = position.timestamp;

    setCurrentPos({ lat: latitude, lng: longitude });
    setAccuracy(gpsAccuracy);

    let currentSpeed = (speed !== null && speed >= 0.5) ? speed : 0;
    if (lastLocation.current) {
      const dist = haversineDistance(lastLocation.current.lat!, lastLocation.current.lng!, latitude, longitude);
      const timeDiff = (timestamp - lastLocation.current.timestamp) / 1000;
      if (timeDiff > 0 && dist > 1.0) {
        totalDistance.current += dist;
        totalTime.current += timeDiff;
        setAvgSpeedMS(totalDistance.current / totalTime.current);
        if (speed === null || speed < 0.5) currentSpeed = dist / timeDiff;
      }
    }

    speedBuffer.current.push(currentSpeed);
    if (speedBuffer.current.length > 5) speedBuffer.current.shift();
    const smoothSpeed = speedBuffer.current.reduce((a, b) => a + b, 0) / speedBuffer.current.length;
    setSpeedMS(smoothSpeed < 0.3 ? 0 : smoothSpeed);

    if (gpsHeading !== null && smoothSpeed > 1.2) {
      updateHeadingSmoothly(gpsHeading);
    }

    if (smoothSpeed > maxSpeedMS) setMaxSpeedMS(smoothSpeed);
    lastLocation.current = { lat: latitude, lng: longitude, accuracy: gpsAccuracy, heading: gpsHeading, timestamp };
  }, [maxSpeedMS]);

  useEffect(() => {
    const watchId = navigator.geolocation.watchPosition(handleLocationUpdate, 
      () => setError("GPS Signal Lost"), 
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [handleLocationUpdate]);

  useEffect(() => {
    const handleOrientation = (e: DeviceOrientationEvent) => {
      if (speedMS < 1.2) {
        const anyEvent = e as any;
        let h: number | null = null;
        if (anyEvent.webkitCompassHeading !== undefined) {
          h = anyEvent.webkitCompassHeading;
        } else if (e.alpha !== null) {
          h = (360 - e.alpha) % 360;
        }
        if (h !== null) updateHeadingSmoothly(h);
      }
    };
    const eventName = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
    window.addEventListener(eventName, handleOrientation as any, true);
    return () => window.removeEventListener(eventName, handleOrientation as any);
  }, [speedMS]);

  useEffect(() => {
    const currentUnitSpeed = convertFromMS(speedMS, unit);
    if (currentUnitSpeed > speedLimit) {
      setIsAlertActive(true);
      if (!alertPlayed.current) { playAlertSound(); alertPlayed.current = true; }
    } else {
      setIsAlertActive(false);
      alertPlayed.current = false;
    }
  }, [speedMS, speedLimit, unit, playAlertSound]);

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const handleResetStats = () => {
    setMaxSpeedMS(0); setAvgSpeedMS(0); totalDistance.current = 0; totalTime.current = 0;
    speedBuffer.current = []; setSpeedMS(0);
  };

  const handleToggleUnit = (u: SpeedUnit) => {
    setActiveUnits(prev => prev.includes(u) ? (prev.length > 1 ? prev.filter(x => x !== u) : prev) : [...prev, u]);
  };

  return (
    <div className={`relative h-screen w-full flex flex-col items-center justify-between p-4 bg-black overflow-hidden transition-all duration-500 ${isAlertActive ? 'speed-alert-active' : ''}`}>
      <div className="absolute inset-0 pointer-events-none opacity-20">
         <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[900px] h-[900px] bg-blue-900/10 rounded-full blur-[140px]"></div>
      </div>

      <Header accuracy={accuracy} timeFormat={timeFormat} heading={heading} />

      <main className="flex-1 w-full flex flex-col items-center justify-center space-y-4 z-10 overflow-y-auto pb-28 no-scrollbar">
        <div className="relative w-full max-w-[420px] aspect-square flex items-center justify-center flex-shrink-0">
            <Speedometer speed={convertFromMS(speedMS, unit)} unit={unit} max={getUnitMax(unit)} isAlert={isAlertActive} />
            <div className="absolute top-[52%] -translate-y-1/2 right-2 z-30 pointer-events-none">
                <Compass heading={heading} />
            </div>
        </div>

        <div className="w-full max-w-md grid grid-cols-2 gap-4 px-2">
            <StatsPanel label="MAX SPEED" value={convertFromMS(maxSpeedMS, unit)} unit={unit} icon={<Maximize2 size={16} className="text-blue-400" />} />
            <StatsPanel label="AVG SPEED" value={convertFromMS(avgSpeedMS, unit)} unit={unit} icon={<RefreshCcw size={16} className="text-green-400" />} />
            
            {showMap && (
              <div className="col-span-2 glass-panel rounded-[32px] p-1.5 h-64 relative overflow-hidden border-white/5 shadow-2xl transition-all animate-in fade-in zoom-in duration-700">
                  <div className="absolute top-4 left-6 z-20 flex items-center gap-2 pointer-events-none">
                      <div className="bg-black/60 backdrop-blur-md p-2 rounded-xl border border-white/10 flex items-center gap-2">
                          <MapIcon size={14} className="text-blue-400" />
                          <span className="text-[10px] font-black text-white tracking-widest uppercase">Course-Up Navigation</span>
                      </div>
                  </div>
                  <div className="w-full h-full rounded-[28px] overflow-hidden">
                      <MiniMap lat={currentPos.lat} lng={currentPos.lng} heading={heading} speed={speedMS} destination={destination} />
                  </div>
              </div>
            )}
        </div>
      </main>

      <footer className="w-full max-w-md glass-panel rounded-[32px] p-4 flex items-center justify-around z-50 mb-4 mx-2 border-white/5 absolute bottom-4">
        <button onClick={() => setIsSettingsOpen(true)} className="p-3 bg-white/5 rounded-2xl active:scale-90 transition-transform">
          <Settings className="text-gray-300" size={24} />
        </button>
        <div className="flex bg-white/5 p-1.5 rounded-2xl border border-white/5 shadow-inner">
          {activeUnits.map((u) => (
            <button key={u} onClick={() => setUnit(u)} className={`px-5 py-2.5 text-[11px] font-black rounded-xl transition-all duration-300 ${unit === u ? 'bg-blue-600 text-white shadow-lg' : 'text-gray-500'}`}>
              {u.toUpperCase()}
            </button>
          ))}
        </div>
        <button onClick={handleToggleFullscreen} className="p-3 bg-white/5 rounded-2xl active:scale-90 transition-transform">
          {isFullscreen ? <Minimize2 className="text-gray-300" size={24} /> : <Maximize2 className="text-gray-300" size={24} />}
        </button>
      </footer>

      {error && (
        <div className="absolute top-24 left-1/2 -translate-x-1/2 glass-panel border-red-500/50 px-6 py-4 rounded-2xl flex items-center gap-3 animate-pulse z-50">
          <AlertTriangle className="text-red-500" />
          <span className="text-xs font-black uppercase tracking-widest">{error}</span>
        </div>
      )}

      <SettingsDrawer 
        isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} 
        speedLimit={speedLimit} setSpeedLimit={setSpeedLimit} unit={unit} 
        activeUnits={activeUnits} toggleUnit={handleToggleUnit}
        timeFormat={timeFormat} setTimeFormat={setTimeFormat} resetStats={handleResetStats} 
        showMap={showMap} setShowMap={setShowMap} destination={destination} setDestination={setDestination}
      />
    </div>
  );
};
