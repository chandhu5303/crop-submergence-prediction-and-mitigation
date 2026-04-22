/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useRef } from 'react';
import ReactDOM from 'react-dom/client';
import L from 'leaflet';
import { MapContainer, TileLayer, Polygon, Marker, Popup, useMap, CircleMarker, useMapEvents } from 'react-leaflet';

// Helper function to check if a point is inside a polygon using the ray-casting algorithm
const isPointInPolygon = (point, polygon) => {
    const x = point[0], y = point[1];
    let isInside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const xi = polygon[i][0], yi = polygon[i][1];
        const xj = polygon[j][0], yj = polygon[j][1];
        const intersect = ((yi > y) !== (yj > y))
            && (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
        if (intersect) isInside = !isInside;
    }
    return isInside;
};

// Custom icons for the user's location marker
const userLocationIcon = L.divIcon({
    html: `<div class="user-marker"></div>`,
    className: 'user-location-icon',
    iconSize: [24, 24],
});

const userLocationIconInside = L.divIcon({
    html: `<div class="user-marker inside"></div>`,
    className: 'user-location-icon',
    iconSize: [24, 24],
});


const LocationTracker = ({ fieldCoordinates, setNotification }) => {
  const [position, setPosition] = useState(null);
  const [isInsideField, setIsInsideField] = useState(false);
  const map = useMap();
  const watchId = useRef(null);
  const wasInside = useRef(null);
  const isFirstUpdate = useRef(true); // Ref to track the first successful location update.

  useEffect(() => {
    wasInside.current = null;
  }, [fieldCoordinates]);

  useEffect(() => {
    const success = (pos) => {
      const latlng = { lat: pos.coords.latitude, lng: pos.coords.longitude };

      if (isFirstUpdate.current) {
        map.flyTo(latlng, 16);
        isFirstUpdate.current = false;
      }
      setPosition(latlng);

      if (fieldCoordinates.length > 2) {
        const currentPosition = [pos.coords.latitude, pos.coords.longitude];
        const isInside = isPointInPolygon(currentPosition, fieldCoordinates);
        setIsInsideField(isInside);

        if (wasInside.current === null) {
          wasInside.current = isInside;
        } else if (isInside && !wasInside.current) {
          setNotification('You have entered the defined field area.');
          wasInside.current = true;
        } else if (!isInside && wasInside.current) {
          setNotification('You have left the defined field area.');
          wasInside.current = false;
        }
      }
    };

    const error = () => {
      console.error("Unable to retrieve your location");
      setNotification("Could not access your GPS location.");
    };

    const options = {
      enableHighAccuracy: true,
      timeout: 5000,
      maximumAge: 0,
    };
    
    isFirstUpdate.current = true; // Reset flag when effect runs
    watchId.current = navigator.geolocation.watchPosition(success, error, options);

    return () => {
      if (watchId.current) {
        navigator.geolocation.clearWatch(watchId.current);
        watchId.current = null; 
      }
    };
  }, [map, fieldCoordinates, setNotification]); // Correct dependency array, no longer depends on `position`

  return position === null ? null : (
    <Marker position={position} icon={isInsideField ? userLocationIconInside : userLocationIcon}>
      <Popup>Your current location</Popup>
    </Marker>
  );
};

const MapInteractionController = ({ isDrawing, setFieldCoordinates }) => {
  const map = useMapEvents({
    click(e) {
      if (isDrawing) {
        setFieldCoordinates(prev => [...prev, [e.latlng.lat, e.latlng.lng] as [number, number]]);
      } else {
        L.popup()
          .setLatLng(e.latlng)
          .setContent(`Coordinates: ${e.latlng.lat.toFixed(4)}, ${e.latlng.lng.toFixed(4)}`)
          .openOn(map);
      }
    },
  });
  return null;
};

const LiveAssetFeed = ({ fieldCoordinates }) => {
    const [assets, setAssets] = useState([]);

    useEffect(() => {
        if (fieldCoordinates.length < 3) {
            setAssets([]);
            return;
        }

        const bounds = L.latLngBounds(fieldCoordinates);
        const initialAssets = Array.from({ length: 4 }).map((_, i) => {
            let randomPoint;
            let attempts = 0;
            do {
                randomPoint = [
                    bounds.getSouth() + Math.random() * (bounds.getNorth() - bounds.getSouth()),
                    bounds.getWest() + Math.random() * (bounds.getEast() - bounds.getWest())
                ];
                attempts++;
            } while (!isPointInPolygon(randomPoint, fieldCoordinates) && attempts < 100);

            if (attempts >= 100) {
                const center = bounds.getCenter();
                randomPoint = [center.lat, center.lng];
            }

            return {
                id: i + 1,
                position: randomPoint,
                velocity: [(Math.random() - 0.5) * 0.00015, (Math.random() - 0.5) * 0.00015]
            };
        });
        setAssets(initialAssets);
    }, [fieldCoordinates]);

    useEffect(() => {
        if (assets.length === 0 || fieldCoordinates.length < 3) return;

        const interval = setInterval(() => {
            setAssets(currentAssets => currentAssets.map(asset => {
                let newLat = asset.position[0] + asset.velocity[0];
                let newLng = asset.position[1] + asset.velocity[1];
                let newVelocity = asset.velocity;

                if (!isPointInPolygon([newLat, newLng], fieldCoordinates)) {
                    newVelocity = [-asset.velocity[0], -asset.velocity[1]];
                    newLat = asset.position[0] + newVelocity[0];
                    newLng = asset.position[1] + newVelocity[1];
                }

                const wobble = [(Math.random() - 0.5) * 0.00002, (Math.random() - 0.5) * 0.00002];

                return {
                    ...asset,
                    position: [newLat, newLng],
                    velocity: [newVelocity[0] + wobble[0], newVelocity[1] + wobble[1]],
                };
            }));
        }, 1500);

        return () => clearInterval(interval);
    }, [assets, fieldCoordinates]);

    return assets.map(asset => (
        <CircleMarker
            key={asset.id}
            center={asset.position}
            radius={7}
            pathOptions={{ color: 'var(--asset-color)', fillColor: 'var(--asset-color)', fillOpacity: 0.9 }}
        >
            <Popup>Asset #{asset.id}</Popup>
        </CircleMarker>
    ));
};

const FloodPredictionOverlay = ({ data }) => {
    const getFloodColor = (severity) => {
        if (severity > 0.85) return 'var(--flood-severe)';
        if (severity > 0.65) return 'var(--flood-high)';
        if (severity > 0.4) return 'var(--flood-moderate)';
        return 'var(--flood-low)';
    };

    return data.map((point, index) => (
        <CircleMarker
            key={index}
            center={point.position}
            radius={6}
            pathOptions={{
                color: getFloodColor(point.severity),
                fillColor: getFloodColor(point.severity),
                fillOpacity: 0.7,
                weight: 0,
            }}
        />
    ));
};

const FloodLegend = () => (
    <div className="flood-legend">
        <h4>Flood Severity</h4>
        <div><span style={{ backgroundColor: 'var(--flood-low)' }}></span>Low</div>
        <div><span style={{ backgroundColor: 'var(--flood-moderate)' }}></span>Moderate</div>
        <div><span style={{ backgroundColor: 'var(--flood-high)' }}></span>High</div>
        <div><span style={{ backgroundColor: 'var(--flood-severe)' }}></span>Severe</div>
    </div>
);


const Notification = ({ message }) => {
    if (!message) {
        return null;
    }
    return <div className="notification-overlay">{message}</div>;
};

const LocationInputScreen = ({ onLocationSubmit }) => {
    const [lat, setLat] = useState('');
    const [lng, setLng] = useState('');
    const [errorMsg, setErrorMsg] = useState('');

    const handleSubmit = (e) => {
        e.preventDefault();
        setErrorMsg('');
        const latNum = parseFloat(lat);
        const lngNum = parseFloat(lng);

        if (isNaN(latNum) || isNaN(lngNum) || latNum < -90 || latNum > 90 || lngNum < -180 || lngNum > 180) {
            setErrorMsg('Please enter valid coordinates.\nLatitude: -90 to 90\nLongitude: -180 to 180');
            return;
        }
        onLocationSubmit([latNum, lngNum]);
    };
    
    const handleLatChange = (e) => {
        if (errorMsg) setErrorMsg('');
        setLat(e.target.value);
    };
    const handleLngChange = (e) => {
        if (errorMsg) setErrorMsg('');
        setLng(e.target.value);
    };

    return (
        <div className="location-input-container">
            <div className="location-input-box">
                <h1>Crop Submergence Risk Prediction</h1>
                <p>Enter the coordinates for the center of your field.</p>
                <form onSubmit={handleSubmit}>
                    <div className="form-group">
                        <label htmlFor="latitude">Latitude</label>
                        <input
                            id="latitude"
                            type="number"
                            placeholder="e.g., 30.7333"
                            value={lat}
                            onChange={handleLatChange}
                            required
                        />
                    </div>
                    <div className="form-group">
                        <label htmlFor="longitude">Longitude</label>
                        <input
                            id="longitude"
                            type="number"
                            placeholder="e.g., 76.7794"
                            value={lng}
                            onChange={handleLngChange}
                            required
                        />
                    </div>
                    {errorMsg && <p className="error-message">{errorMsg}</p>}
                    <button type="submit" className="show-map-button">Show Map & Analyze</button>
                </form>
            </div>
        </div>
    );
};

const MainAppView = ({ mapCenter, onLocationChange }) => {
  const INITIAL_RAINFALL = 50;
  const INITIAL_SOIL_MOISTURE = 60;

  const [rainfall, setRainfall] = useState(INITIAL_RAINFALL);
  const [soilMoisture, setSoilMoisture] = useState(INITIAL_SOIL_MOISTURE);
  const [topography, setTopography] = useState('flat');
  const [analysisResult, setAnalysisResult] = useState(null);
  const [isLive, setIsLive] = useState(false);
  const [isTrackingLocation, setIsTrackingLocation] = useState(false);
  const [isAssetFeedLive, setIsAssetFeedLive] = useState(false);
  const [notification, setNotification] = useState('');
  const [floodPredictionData, setFloodPredictionData] = useState(null);
  const [floodPredictionSummary, setFloodPredictionSummary] = useState(null);
  const liveFeedInterval = useRef(null);
  
  const generateInitialField = (center: [number, number]): [number, number][] => {
      const [lat, lng] = center;
      const offset = 0.005;
      return [
        [lat - offset, lng - offset],
        [lat + offset, lng - offset],
        [lat + offset, lng + offset],
        [lat - offset, lng + offset],
      ];
  };

  const [fieldCoordinates, setFieldCoordinates] = useState<[number, number][]>(() => generateInitialField(mapCenter));
  const [isDrawing, setIsDrawing] = useState(false);

  const [pointsOfInterest, setPointsOfInterest] = useState([]);
  const [poiLat, setPoiLat] = useState('');
  const [poiLng, setPoiLng] = useState('');
  const [poiDesc, setPoiDesc] = useState('');

  const riskColor = useMemo(() => {
    if (!analysisResult) return '#3388ff';
    const { level } = analysisResult;
    switch (level) {
      case 'Low': return 'var(--risk-low)';
      case 'Medium': return 'var(--risk-medium)';
      case 'High': return 'var(--risk-high)';
      case 'Severe': return 'var(--risk-severe)';
      default: return '#3388ff';
    }
  }, [analysisResult]);

  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => setNotification(''), 4000);
      return () => clearTimeout(timer);
    }
  }, [notification]);

  const handleAnalyze = () => {
    const rainfallWeight = 0.5;
    const moistureWeight = 0.3;
    const topographyWeight = { flat: 1.0, slope: 0.7, basin: 1.5 };
    const normalizedRainfall = rainfall / 200;
    const normalizedMoisture = soilMoisture / 100;
    let score = (normalizedRainfall * rainfallWeight + normalizedMoisture * moistureWeight) * topographyWeight[topography] * 100;
    score = Math.min(Math.max(score, 0), 100);
    let level;
    if (score < 25) level = 'Low';
    else if (score < 50) level = 'Medium';
    else if (score < 75) level = 'High';
    else level = 'Severe';
    setAnalysisResult({
      score: Math.round(score),
      level,
      mitigation: getMitigationSteps(level, { rainfall, soilMoisture, topography }),
    });
  };
  
  const handlePredictFlood = () => {
      if (fieldCoordinates.length < 3) {
        setNotification("Please define a field area before predicting flood.");
        return;
      }

      const bounds = L.latLngBounds(fieldCoordinates);
      const gridPoints = [];
      const gridSize = 25; // 25x25 grid

      const baseSeverity = ((rainfall / 200) * 0.6) + ((soilMoisture / 100) * 0.4);

      const center = bounds.getCenter();
      const maxDist = center.distanceTo(bounds.getNorthWest());

      for (let i = 0; i < gridSize; i++) {
        for (let j = 0; j < gridSize; j++) {
          const lat = bounds.getSouth() + (bounds.getNorth() - bounds.getSouth()) * (i / gridSize);
          const lng = bounds.getWest() + (bounds.getEast() - bounds.getWest()) * (j / gridSize);
          
          if (isPointInPolygon([lat, lng], fieldCoordinates)) {
            let topoModifier = 1.0;
            switch(topography) {
              case 'basin':
                const distFromCenter = L.latLng(lat, lng).distanceTo(center);
                topoModifier = 1.0 + (1.0 - (distFromCenter / maxDist)) * 1.2; // Center is more severe
                break;
              case 'slope':
                topoModifier = 0.7 + (i / gridSize) * 1.0; // Floods at the 'bottom' (higher latitude index)
                break;
              case 'flat':
                topoModifier = 0.9 + Math.random() * 0.2; // Minor variations
                break;
            }
            
            let severity = Math.min(baseSeverity * topoModifier, 1.0);
            gridPoints.push({ position: [lat, lng], severity });
          }
        }
      }
      setFloodPredictionData(gridPoints);
      generateFloodSummary(gridPoints);
  };
  
  const generateFloodSummary = (gridPoints) => {
    if (!gridPoints || gridPoints.length === 0) {
        setFloodPredictionSummary(null);
        return;
    }
    const totalPoints = gridPoints.length;
    const severeCount = gridPoints.filter(p => p.severity > 0.85).length;
    const highCount = gridPoints.filter(p => p.severity > 0.65 && p.severity <= 0.85).length;
    
    const impactedPercent = Math.round(((severeCount + highCount) / totalPoints) * 100);
    let likelihood = "Low";
    if (impactedPercent > 50) likelihood = "High";
    else if (impactedPercent > 20) likelihood = "Moderate";

    const actions = [];
    if (likelihood === "High") {
        actions.push("Immediate action required: Activate all drainage systems.");
        actions.push("Consider deploying emergency flood barriers to critical zones.");
    } else if (likelihood === "Moderate") {
        actions.push("Monitor low-lying areas closely.");
        actions.push("Prepare drainage systems for potential activation.");
    } else {
        actions.push("Continue routine monitoring of water levels.");
    }

    setFloodPredictionSummary({
        likelihood,
        impactedPercent,
        actions
    });
  };

  useEffect(() => {
    if (isLive) handleAnalyze();
  }, [rainfall, soilMoisture, topography, isLive]);

  useEffect(() => {
    if (isLive) {
      liveFeedInterval.current = window.setInterval(() => {
        setRainfall(prev => Math.round(Math.max(0, Math.min(200, prev + (Math.random() - 0.45) * 10))));
        setSoilMoisture(prev => Math.round(Math.max(0, Math.min(100, prev + (Math.random() - 0.4) * 5))));
      }, 2000);
    } else {
      if (liveFeedInterval.current) clearInterval(liveFeedInterval.current);
    }
    return () => {
      if (liveFeedInterval.current) clearInterval(liveFeedInterval.current);
    };
  }, [isLive]);

  const handleDefineAreaClick = () => {
    if (!isDrawing) setFieldCoordinates([]);
    setIsDrawing(!isDrawing);
  };

  const handleClearAreaClick = () => {
    if (isDrawing) setIsDrawing(false);
    setFieldCoordinates([]);
    setFloodPredictionData(null);
    setFloodPredictionSummary(null);
  };

  const handleAddPointOfInterest = () => {
    const lat = parseFloat(poiLat);
    const lng = parseFloat(poiLng);
    if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      setNotification('Please enter valid coordinates for the Point of Interest.');
      return;
    }
    setPointsOfInterest(prev => [...prev, { id: Date.now(), lat, lng, desc: poiDesc }]);
    setPoiLat('');
    setPoiLng('');
    setPoiDesc('');
  };

  const handleClearPointsOfInterest = () => setPointsOfInterest([]);
  const handleClearLiveFeeds = () => { setIsLive(false); setIsAssetFeedLive(false); };
  const handleStopAndReset = () => {
    setIsLive(false);
    setIsAssetFeedLive(false);
    setRainfall(INITIAL_RAINFALL);
    setSoilMoisture(INITIAL_SOIL_MOISTURE);
    setAnalysisResult(null);
    setFloodPredictionData(null);
    setFloodPredictionSummary(null);
  };

  const getMitigationSteps = (level, inputs) => {
    const steps = [];
    if (level === 'Low') steps.push('Continue standard monitoring.');
    else if (level === 'Medium') steps.push('Increase monitoring frequency.', 'Delay irrigation if possible.');
    else if (level === 'High') steps.push('Activate drainage pumps.', 'Inspect field boundaries.');
    else if (level === 'Severe') steps.push('EMERGENCY: Deploy flood barriers.', 'Ensure personnel safety.');
    return steps;
  };

  const RiskResults = ({ result }) => {
    if (!result) return <div className="results-placeholder"><p>Run analysis for risk prediction.</p></div>;
    const { score, level, mitigation } = result;
    return (
      <>
        <div className="risk-display">
          <div className="risk-score" style={{ color: riskColor }}>{score}%</div>
          <div className="risk-level" style={{ backgroundColor: riskColor }}>{level} Risk</div>
        </div>
        <div className="mitigation-steps">
          <h3>Recommended Mitigation:</h3>
          <ul>{mitigation.map((step, index) => <li key={index}>{step}</li>)}</ul>
        </div>
      </>
    );
  };
  
  const FloodPredictionResults = ({ summary }) => {
      if (!summary) return <div className="results-placeholder"><p>Run flood prediction for detailed analysis.</p></div>;
      
      return (
          <>
              <div className="flood-summary">
                  <p>Likelihood: <strong>{summary.likelihood}</strong></p>
                  <p>Impacted Area: <strong>~{summary.impactedPercent}%</strong></p>
              </div>
              <div className="mitigation-steps">
                  <h3>Recommended Actions:</h3>
                  <ul>{summary.actions.map((action, index) => <li key={index}>{action}</li>)}</ul>
              </div>
          </>
      );
  };

  return (
    <>
      <header className="header">
        <h1>Crop Submergence Risk Prediction</h1>
         <button className="change-location-button" onClick={onLocationChange}>Change Location</button>
      </header>
      <div className="app-container">
        <div className={`map-panel ${isDrawing ? 'drawing-mode' : ''}`}>
          <Notification message={notification} />
          <button
            className={`location-button ${isTrackingLocation ? 'active' : ''}`}
            onClick={() => setIsTrackingLocation(!isTrackingLocation)}
            title={isTrackingLocation ? 'Stop tracking' : 'Track my location'}
          >
            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 8c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4-1.79-4-4-4zm8.94 3c-.46-4.17-3.77-7.48-7.94-7.94V1h-2v2.06C6.83 3.52 3.52 6.83 3.06 11H1v2h2.06c.46 4.17 3.77 7.48 7.94 7.94V23h2v-2.06c4.17-.46 7.48-3.77 7.94-7.94H23v-2h-2.06zM12 19c-3.87 0-7-3.13-7-7s3.13-7 7-7 7 3.13 7 7-3.13 7-7 7z" /></svg>
          </button>
          {floodPredictionData && <FloodLegend />}
          <MapContainer center={mapCenter} zoom={15} scrollWheelZoom={true}>
            <TileLayer url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png" />
            {fieldCoordinates.length > 2 && <Polygon pathOptions={{ color: riskColor, fillColor: riskColor, fillOpacity: 0.5 }} positions={fieldCoordinates} />}
            {fieldCoordinates.map((position: [number, number], idx) => 
               <CircleMarker key={idx} center={position} radius={5} pathOptions={{ color: 'var(--header-bg)', fillColor: 'var(--accent-color)', fillOpacity: 1 }} />
            )}
            {pointsOfInterest.map(point => (
              <Marker key={point.id} position={[point.lat, point.lng]}><Popup>{point.desc || `Coords: ${point.lat.toFixed(4)}, ${point.lng.toFixed(4)}`}</Popup></Marker>
            ))}
            {isTrackingLocation && <LocationTracker fieldCoordinates={fieldCoordinates} setNotification={setNotification} />}
            {isAssetFeedLive && <LiveAssetFeed fieldCoordinates={fieldCoordinates} />}
            {floodPredictionData && <FloodPredictionOverlay data={floodPredictionData} />}
            <MapInteractionController isDrawing={isDrawing} setFieldCoordinates={setFieldCoordinates} />
          </MapContainer>
        </div>
        <aside className="sidebar">
           <div className="panel">
            <h2>1. Input Parameters</h2>
            <div className="control-group">
              <label>Predicted Rainfall: <span>{rainfall} mm</span></label>
              <input type="range" min={0} max={200} value={rainfall} onChange={(e) => setRainfall(Number(e.target.value))} disabled={isLive} />
            </div>
            <div className="control-group">
              <label>Soil Moisture: <span>{soilMoisture}%</span></label>
              <input type="range" min={0} max={100} value={soilMoisture} onChange={(e) => setSoilMoisture(Number(e.target.value))} disabled={isLive} />
            </div>
            <div className="control-group">
              <label>Field Topography:</label>
              <select value={topography} onChange={(e) => setTopography(e.target.value)} disabled={isLive}>
                <option value="flat">Flat Plain</option>
                <option value="slope">Gentle Slope</option>
                <option value="basin">Low-lying Basin</option>
              </select>
            </div>
             <div className="control-group">
                <p>Define custom field area.</p>
                <div className="button-group">
                    <button onClick={handleDefineAreaClick} className="secondary-button">{isDrawing ? 'Finish Defining' : 'Define Area'}</button>
                    <button onClick={handleClearAreaClick} className="secondary-button danger">Clear Area</button>
                </div>
            </div>
             <div className="control-group">
                <p>Mark a Point of Interest</p>
                <div className="poi-input-group">
                  <input type="number" placeholder="Latitude" value={poiLat} onChange={(e) => setPoiLat(e.target.value)} />
                  <input type="number" placeholder="Longitude" value={poiLng} onChange={(e) => setPoiLng(e.target.value)} />
                </div>
                <input type="text" placeholder="Description (optional)" value={poiDesc} onChange={(e) => setPoiDesc(e.target.value)} />
                <div className="button-group">
                   <button onClick={handleAddPointOfInterest} className="secondary-button">Add Point</button>
                   <button onClick={handleClearPointsOfInterest} className="secondary-button danger">Clear Points</button>
                </div>
            </div>
             <div className="control-group live-feed-toggle">
              <label>Enable Live Data Feed</label>
              <label className="switch"><input type="checkbox" checked={isLive} onChange={(e) => setIsLive(e.target.checked)} /><span className="slider round"></span></label>
            </div>
            <div className="control-group live-feed-toggle">
              <label>Enable Live Asset Feed</label>
              <label className="switch"><input type="checkbox" checked={isAssetFeedLive} onChange={(e) => setIsAssetFeedLive(e.target.checked)} /><span className="slider round"></span></label>
            </div>
            <div className="main-actions-group">
                <button className="analyze-button" onClick={handleAnalyze} disabled={isLive}>{isLive ? 'ANALYZING LIVE...' : 'Analyze Risk'}</button>
                <button className="predict-flood-button" onClick={handlePredictFlood} disabled={isLive}>Predict Flood</button>
                {(isLive || isAssetFeedLive) && (
                    <>
                        <button onClick={handleClearLiveFeeds} className="clear-feed-button">Stop Live Feeds</button>
                        <button onClick={handleStopAndReset} className="stop-reset-button">Stop & Reset</button>
                    </>
                )}
            </div>
          </div>
          <div className="panel">
            <h2>2. Risk Analysis & Mitigation</h2>
            <RiskResults result={analysisResult} />
          </div>
          {floodPredictionSummary && (
             <div className="panel">
                <h2>3. Flood Prediction Analysis</h2>
                <FloodPredictionResults summary={floodPredictionSummary} />
             </div>
          )}
        </aside>
      </div>
    </>
  );
};

const App = () => {
    const [mapCenter, setMapCenter] = useState<[number, number] | null>(null);

    const handleLocationSubmit = (coords: [number, number]) => {
        setMapCenter(coords);
    };

    const handleLocationChange = () => {
        setMapCenter(null);
    };

    if (!mapCenter) {
        return <LocationInputScreen onLocationSubmit={handleLocationSubmit} />;
    }

    return <MainAppView mapCenter={mapCenter} onLocationChange={handleLocationChange} />;
};

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);