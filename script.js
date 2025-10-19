'use strict';

// Single cleaned script for the app
(function () {
	// Helpers
	function $(id) { return document.getElementById(id); }
	function exists(el) { return typeof el !== 'undefined' && el !== null; }

	// Geocoding helper (Nominatim)
	// --- Geocode a location name to coordinates using Nominatim ---
function geocodeLocation(query) {
  return fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}`)
    .then(res => res.json())
    .then(data => {
      if (data && data.length > 0) {
        return [parseFloat(data[0].lat), parseFloat(data[0].lon)];
      } else {
        throw new Error('Location not found: ' + query);
      }
    });
}

	// Expose initializeMap globally
	window.initializeMap = function initializeMap() {
		if (window._mapInitialized) return;
		window._mapInitialized = true;
		window.map = L.map('map', { zoomControl: false }).setView([20.5937, 78.9629], 6);

		const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
			maxZoom: 19,
			attribution: '© OpenStreetMap contributors'
		}).addTo(window.map);

		// keep reference to the normal tile layer so we can toggle later
		window.normalTileLayer = osm;
		// placeholders for satellite mode
		window.satelliteTileLayer = null;
		window.satelliteLabelsLayer = null;
		window.isSatelliteView = false;

		L.control.zoom({ position: 'bottomright' }).addTo(window.map);

		// Try to add a sample icon if available
		try {
			const busIcon = L.icon({ iconUrl: 'bus.jpeg', iconSize: [28,28], iconAnchor: [14,28] });
			L.marker([10.77534, 78.70338], { title: 'Kottapattu Bus Stop', icon: busIcon }).addTo(window.map).bindPopup('<b>Kottapattu Bus Stop</b>');
		} catch (e) { /* ignore missing icon */ }


    		
	};

	// Clean, single DOM ready block
	document.addEventListener('DOMContentLoaded', function () {
		// Query commonly used elements safely
		const dashboard = $('dashboard-overlay');
		const mainApp = $('main-app-content');
		const loginBtn = $('login-btn');

		const openSearchBtn = $('open-search-bar-btn');
		const searchBar = $('search-bar');
		const searchOverlay = $('search-bar-overlay');

		const tiltBtn = $('tilt-map-btn');
		const routeBtn = $('route-btn');
		const fromInput = $('from-input');
		const toInput = $('to-input');
		const routeInfo = $('route-info');
		const distanceSpan = $('distance');
		const durationSpan = $('duration');

		const info = $('info');

		// Simple login handling
		if (dashboard && mainApp && loginBtn) {
			mainApp.style.display = 'none';
			dashboard.style.display = 'flex';
			loginBtn.addEventListener('click', function () {
				dashboard.style.display = 'none';
				mainApp.style.display = '';
				if (typeof window.initializeMap === 'function') setTimeout(window.initializeMap, 100);
			});
		}

		// Sidebar open/close
		function closeSidebar() {
			if (searchBar && searchOverlay) { searchBar.style.transform = 'translateX(-100%)'; searchOverlay.style.display = 'none'; }
		}
		if (openSearchBtn && searchBar && searchOverlay) {
			openSearchBtn.addEventListener('click', function () { searchBar.style.transform = 'translateX(0)'; searchOverlay.style.display = 'block'; });
			searchOverlay.addEventListener('click', closeSidebar);
			['route-btn','search-btn','server-data-btn','satellite-view-btn','tilt-map-btn'].forEach(id => {
				const b = $(id); if (b) b.addEventListener('click', closeSidebar);
			});
		}

		// Tilt map
		if (tiltBtn && $('map')) {
			tiltBtn.addEventListener('click', function () {
				const mapDiv = $('map');
				if (!mapDiv) return;
				if (!mapDiv.classList.contains('tilted')) {
					mapDiv.style.transform = 'perspective(800px) rotateX(90deg)';
					mapDiv.classList.add('tilted');
					tiltBtn.textContent = 'Untilt';
				} else {
					mapDiv.style.transform = '';
					mapDiv.classList.remove('tilted');
					tiltBtn.textContent = 'Tilt';
				}
			});
		}

		// Route finding (OSRM) - safe checks
		if (routeBtn && fromInput && toInput && info) {
			routeBtn.addEventListener('click', function () {
				const f = fromInput.value.trim(), t = toInput.value.trim();
				if (!f || !t) { info.textContent = 'Please enter both FROM and TO locations.'; return; }
				info.textContent = 'Finding route...';
				function parseCoords(s) {
					const m = s.match(/^\s*(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)\s*$/);
					return m ? [parseFloat(m[1]), parseFloat(m[2])] : null;
				}
				const p1 = parseCoords(f) ? Promise.resolve(parseCoords(f)) : geocodeLocation(f);
				const p2 = parseCoords(t) ? Promise.resolve(parseCoords(t)) : geocodeLocation(t);
				Promise.all([p1, p2]).then(([fromCoords, toCoords]) => {
					if (!window.map) { info.textContent = 'Map not initialized.'; return; }
					// Clear previous route
					if (window.__routeLine) { try { window.map.removeLayer(window.__routeLine); } catch(e){} window.__routeLine = null; }
					const url = `https://router.project-osrm.org/route/v1/driving/${fromCoords[1]},${fromCoords[0]};${toCoords[1]},${toCoords[0]}?overview=full&geometries=geojson`;
					fetch(url).then(r => r.json()).then(data => {
						if (data.routes && data.routes.length) {
							const route = data.routes[0];
							const coords = route.geometry.coordinates.map(c => [c[1], c[0]]);
							window.__routeLine = L.polyline(coords, { color: 'blue', weight: 5 }).addTo(window.map);
							window.map.fitBounds(window.__routeLine.getBounds(), { padding: [40,40] });
							if (distanceSpan) distanceSpan.textContent = `Distance: ${(route.distance/1000).toFixed(2)} km`;
							if (durationSpan) durationSpan.textContent = `Time: ${Math.round(route.duration/60)} min`;
							if (routeInfo) routeInfo.style.display = 'flex';
							info.textContent = 'Route found!';
						} else { info.textContent = 'No route found.' ; if (routeInfo) routeInfo.style.display = 'none'; }
					}).catch(() => { info.textContent = 'Error fetching route.'; if (routeInfo) routeInfo.style.display = 'none'; });
				}).catch(err => { info.textContent = err.message || 'Geocoding error'; if (routeInfo) routeInfo.style.display = 'none'; });
			});
		}

		// Search (Nominatim)
		const searchBtn = $('search-btn'), locationInput = $('location-input');
		if (searchBtn && locationInput && info) {
			searchBtn.addEventListener('click', function () {
				const q = locationInput.value.trim(); if (!q) { info.textContent = 'Please enter a location to search.'; return; }
				info.textContent = `Searching for "${q}"...`;
				geocodeLocation(q).then(([lat, lon]) => {
					if (!window.map) { info.textContent = 'Map not initialized.'; return; }
					if (window._searchMarker) try{ window.map.removeLayer(window._searchMarker);}catch(e){}
					window._searchMarker = L.marker([lat, lon]).addTo(window.map).bindPopup(`Search: ${q}`).openPopup();
					window.map.setView([lat, lon], 16);
					info.textContent = `Found: ${q} (Lat: ${lat.toFixed(5)}, Lng: ${lon.toFixed(5)})`;
				}).catch(()=> info.textContent = 'Location not found.');
			});
		}

		// Bus Entry dialog: autofill lat/lng and live share from device
		const busEntryBtn = $('bus-entry-btn');
		const busEntryDialog = $('bus-entry-dialog');
		const busEntryName = $('bus-entry-name');
		const busEntryMobile = $('bus-entry-mobile');
		const busEntryLat = $('bus-entry-lat');
		const busEntryLng = $('bus-entry-lng');
		const busEntryBusNo = $('bus-entry-busno');
		const busEntryUseLocationBtn = $('bus-entry-use-location-btn');
		const busEntrySubmitBtn = $('bus-entry-submit-btn');
		const busEntryCancelBtn = $('bus-entry-cancel-btn');
		const busEntryStatus = $('bus-entry-status');
		let busShareInterval = null, busMarker = null, currentBusMobile = null;

		function setBusStatus(msg, show=true){ if (busEntryStatus) { busEntryStatus.textContent = msg||''; busEntryStatus.style.display = show ? 'block' : 'none'; } }

		// --- Start a single geolocation watch and cache latest coords ---
		// This asks permission once and then keeps window.lastPosition updated.
		window.lastPosition = null;
		window.geoWatchId = null;
		window.geoWatchStarted = false;

		function startPositionWatch() {
			if (!navigator.geolocation) return;
			try {
				// create watcher if not created
				if (window.geoWatchId == null) {
					window.geoWatchId = navigator.geolocation.watchPosition(function (pos) {
						window.lastPosition = pos;
						// optionally update a global marker if user already used Fix My Location
						if (window.marker && window.map) {
							try { window.marker.setLatLng([pos.coords.latitude, pos.coords.longitude]); } catch (e) {}
						}
						// store permission granted flag so future loads know watcher was allowed
						localStorage.setItem('geoPermissionGranted', '1');
						window.geoWatchStarted = true;
					}, function (err) {
						// ignore; UI will handle when attempting to use location
						console.warn('watchPosition error', err);
					}, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
				}
			} catch (e) { console.warn('Could not start watchPosition', e); }
		}

		// Helper: start watcher only when needed (or when permission previously granted)
		function ensurePositionWatchStarted() {
			if (window.geoWatchStarted) return;
			// If we previously recorded permission, start silently on load
			if (localStorage.getItem('geoPermissionGranted') === '1' || window.geoWatchId == null) {
				startPositionWatch();
			}
		}
		// If user already granted earlier, start watcher now (no new prompt).
		if (localStorage.getItem('geoPermissionGranted') === '1') {
			ensurePositionWatchStarted();
		}

		// Bus Entry dialog handling
		function fillCurrentLocationIntoDialog(showStatus=true) {
			// Prefer cached lastPosition from the single watcher (avoids re-prompting)
			if (window.lastPosition) {
				const lat = window.lastPosition.coords.latitude.toFixed(6), lng = window.lastPosition.coords.longitude.toFixed(6);
				if (busEntryLat) busEntryLat.value = lat;
				if (busEntryLng) busEntryLng.value = lng;
				if (showStatus) { setBusStatus('Location filled (cached)', true); setTimeout(()=> setBusStatus('', false), 1200); }
				return;
			}
			// Fallback to one-time getCurrentPosition (this may prompt only if not previously allowed)
			if (!navigator.geolocation) { if (showStatus) setBusStatus('Geolocation not supported', true); return; }
			if (showStatus) setBusStatus('Fetching device location...', true);
			navigator.geolocation.getCurrentPosition(function (pos) {
				const lat = pos.coords.latitude.toFixed(6), lng = pos.coords.longitude.toFixed(6);
				if (busEntryLat) busEntryLat.value = lat;
				if (busEntryLng) busEntryLng.value = lng;
				if (showStatus) setBusStatus('Location filled', true);
				setTimeout(()=> setBusStatus('', false), 1200);
				// ensure we have a watcher ongoing for subsequent updates (starts watcher after user granted)
				ensurePositionWatchStarted();
			}, function (err) { if (showStatus) setBusStatus('Error getting location: '+(err && err.message?err.message:'unknown'), true); }, { enableHighAccuracy:true, timeout:15000 });
		}

		if (busEntryBtn && busEntryDialog) {
			busEntryBtn.addEventListener('click', function () {
				// reset fields
				if (busEntryName) busEntryName.value = '';
				if (busEntryMobile) busEntryMobile.value = '';
				if (busEntryLat) busEntryLat.value = '';
				if (busEntryLng) busEntryLng.value = '';
				if (busEntryBusNo) busEntryBusNo.value = '';
				setBusStatus('', false);
				busEntryDialog.style.display = 'flex';
				fillCurrentLocationIntoDialog(true);
			});
		}
		if (busEntryUseLocationBtn) busEntryUseLocationBtn.addEventListener('click', ()=> fillCurrentLocationIntoDialog(true));

		function startBusSharing(name, mobile, busno='') {
			// Use cached lastPosition (from watcher) to avoid repeated permission prompts.
			if (!navigator.geolocation) { setBusStatus('Geolocation not supported', true); return; }
			currentBusMobile = mobile;
			// initial share using cached position if available
			const usePos = window.lastPosition;
			if (usePos) {
				const lat = usePos.coords.latitude, lng = usePos.coords.longitude;
				fetch('/share-location', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ name, mobile, lat, lng, busno }) }).catch(()=>{});
				if (window.map) {
					if (busMarker) { busMarker.setLatLng([lat, lng]); } else { busMarker = L.marker([lat,lng]).addTo(window.map).bindPopup(`<b>${name}</b><br>${mobile}`); }
					window.map.setView([lat, lng], 16);
				}
				setBusStatus('Sharing started', true);
			} else {
				// no cached position yet — request once, watcher will be started by fillCurrentLocationIntoDialog or startPositionWatch
				navigator.geolocation.getCurrentPosition(function (pos) {
					const lat = pos.coords.latitude, lng = pos.coords.longitude;
					fetch('/share-location', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ name, mobile, lat, lng, busno }) }).catch(()=>{});
					if (window.map) {
						if (busMarker) { busMarker.setLatLng([lat, lng]); } else { busMarker = L.marker([lat,lng]).addTo(window.map).bindPopup(`<b>${name}</b><br>${mobile}`); }
						window.map.setView([lat, lng], 16);
					}
					setBusStatus('Sharing started', true);
					ensurePositionWatchStarted();
				}, function (err) { setBusStatus('Error getting location: '+(err && err.message?err.message:'unknown'), true); }, { enableHighAccuracy:true, timeout:15000 });
			}

			// periodic share every 2s: send lastPosition if available; otherwise skip until available
			if (busShareInterval) clearInterval(busShareInterval);
			busShareInterval = setInterval(function () {
				const p = window.lastPosition;
				if (p) {
					const la = p.coords.latitude, ln = p.coords.longitude;
					fetch('/share-location', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ name, mobile, lat:la, lng:ln, busno }) }).catch(()=>{});
					if (busMarker && window.map) busMarker.setLatLng([la,ln]); else if (window.map) busMarker = L.marker([la,ln]).addTo(window.map).bindPopup(`<b>${name}</b><br>${mobile}`);
				}
				// else: no position yet — wait for watcher to populate it
			}, 2000);
			if (busEntryDialog) busEntryDialog.style.display = 'none';
		}
		function stopBusSharing() {
			if (busShareInterval) { clearInterval(busShareInterval); busShareInterval = null; }
			if (currentBusMobile) {
				fetch('/stop-tracking', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ mobile: currentBusMobile }) }).catch(()=>{});
			}
			currentBusMobile = null;
			if (busMarker && window.map) { try{ window.map.removeLayer(busMarker); }catch(e){} busMarker = null; }
			setBusStatus('', false);
		}
		if (busEntrySubmitBtn) {
			busEntrySubmitBtn.addEventListener('click', function () {
				const name = (busEntryName && busEntryName.value.trim()) || '';
				const mobile = (busEntryMobile && busEntryMobile.value.trim()) || '';
				const busno = (busEntryBusNo && busEntryBusNo.value.trim()) || '';
				if (!name || !mobile) { setBusStatus('Please enter name and mobile', true); return; }
				startBusSharing(name, mobile, busno);
			});
		}
		if (busEntryCancelBtn) busEntryCancelBtn.addEventListener('click', function () { if (busEntryDialog) busEntryDialog.style.display='none'; stopBusSharing(); });

		// Live map updates (poll /locations)
		let liveFetchInterval = null, allUserMarkers = {};
		function startLiveMapUpdates() {
			if (liveFetchInterval) clearInterval(liveFetchInterval);
			liveFetchInterval = setInterval(function () {
				fetch('/locations').then(r => r.json()).then(data => {
					if (!window.map) return;
					// clear old markers
					Object.values(allUserMarkers).forEach(m=>{ try{ window.map.removeLayer(m); }catch(e){} });
					allUserMarkers = {};
					if (data && Array.isArray(data.locations)) {
						data.locations.forEach(loc=>{
							try {
								const m = L.marker([loc.lat, loc.lng]).addTo(window.map).bindPopup(`<b>${loc.name}</b><br>${loc.busno||''}`);
								allUserMarkers[loc.mobile || (loc.busno||loc.name)] = m;
							} catch(e){}
						});
					}
				}).catch(()=>{});
			}, 2000);
		}
		startLiveMapUpdates();

		// View DB panel (compact)
		const viewDbBtn = $('view-db-btn'), viewDbPanel = $('view-db-panel'), viewDbList = $('view-db-list'), viewDbPanelClose = $('view-db-panel-close');
		if (viewDbBtn && viewDbPanel && viewDbList) {
			viewDbBtn.addEventListener('click', function () {
				if (viewDbPanel.style.display === 'block') { viewDbPanel.style.display = 'none'; if (window.viewDbMarkers) { Object.values(window.viewDbMarkers).forEach(m=>{ try{ window.map.removeLayer(m);}catch(e){} }); window.viewDbMarkers = {}; } return; }
				viewDbPanel.style.display = 'block';
				viewDbList.innerHTML = '<div style="padding:8px;color:#666">Loading...</div>';
				fetch((window.location.origin || '') + '/view-db').then(r=>r.json()).then(data=>{
					viewDbList.innerHTML = '';
					(data || []).forEach(row=>{
						const item = document.createElement('div');
						item.style.display='flex'; item.style.justifyContent='space-between'; item.style.alignItems='center'; item.style.padding='6px'; item.style.border='1px solid rgba(0,0,0,0.06)'; item.style.marginBottom='6px';
						const infoDiv = document.createElement('div'); infoDiv.innerHTML = `<strong>${row.name||row.busno||''}</strong><div style="font-size:12px">${row.mobile||''}</div><div style="font-size:12px;color:#666">${row.lat}, ${row.lng}</div>`;
						const ctrl = document.createElement('div');
						const showBtn = document.createElement('button'); showBtn.textContent='Show'; showBtn.style.marginRight='6px';
						showBtn.addEventListener('click', function(){ const la=parseFloat(row.lat), ln=parseFloat(row.lng); if (isNaN(la)||isNaN(ln)||!window.map) return; if (!window.viewDbMarkers) window.viewDbMarkers={}; const key = row.mobile||row.busno||row.name; if (window.viewDbMarkers[key]) try{ window.map.removeLayer(window.viewDbMarkers[key]); }catch(e){} const m=L.marker([la,ln]).addTo(window.map).bindPopup(`<b>${row.name||''}</b><br>${row.mobile||''}`).openPopup(); window.viewDbMarkers[key]=m; window.map.setView([la,ln],16); });
						ctrl.appendChild(showBtn); item.appendChild(infoDiv); item.appendChild(ctrl); viewDbList.appendChild(item);
					});
				}).catch(err=>{ viewDbList.innerHTML = '<div style="padding:8px;color:#c00">Error loading data.</div>'; console.error(err); });
			});
			if (viewDbPanelClose) viewDbPanelClose.addEventListener('click', function(){ viewDbPanel.style.display='none'; if (window.viewDbMarkers) { Object.values(window.viewDbMarkers).forEach(m=>{ try{ window.map.removeLayer(m);}catch(e){} }); window.viewDbMarkers={}; }});
		}

		// Satellite View toggle
		const satelliteViewBtn = $('satellite-view-btn');
		if (satelliteViewBtn) {
			satelliteViewBtn.addEventListener('click', function () {
				// ensure map and normal layer exist
				if (!window.map) return;
				// lazy-create satellite layers when needed
				if (!window.satelliteTileLayer) {
					try {
						window.satelliteTileLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
							maxZoom: 19,
							attribution: 'Tiles © Esri'
						});
					} catch (e) {
						console.warn('Could not create satellite tile layer', e);
						return;
					}
				}
				if (!window.isSatelliteView) {
					// switch to satellite: remove normal and add satellite
					try { if (window.normalTileLayer && window.map.hasLayer(window.normalTileLayer)) window.map.removeLayer(window.normalTileLayer); } catch (e) {}
					window.satelliteTileLayer.addTo(window.map);
					satelliteViewBtn.textContent = 'Normal View';
					window.isSatelliteView = true;
				} else {
					// switch back to normal tiles
					try { if (window.satelliteTileLayer && window.map.hasLayer(window.satelliteTileLayer)) window.map.removeLayer(window.satelliteTileLayer); } catch (e) {}
					if (window.normalTileLayer) window.normalTileLayer.addTo(window.map);
					satelliteViewBtn.textContent = 'Satellite View';
					window.isSatelliteView = false;
				}
			});
		}

		// Fix (center) to user's current location button (improved)
		const fixLocationBtn = $('fix-location-btn');
		if (fixLocationBtn) {
			function getCurrentPositionPromise(options) {
				return new Promise((resolve, reject) => {
					if (!navigator.geolocation) return reject(new Error('Geolocation not supported'));
					navigator.geolocation.getCurrentPosition(resolve, reject, options);
				});
			}

			fixLocationBtn.addEventListener('click', async function () {
				// Prefer using cached lastPosition from the watcher
				if (info) info.textContent = 'Getting current location...';
				let pos = window.lastPosition;
				if (!pos) {
					// fallback to one-time get (may prompt if user hasn't allowed previously)
					try {
						const pos = await getCurrentPositionPromise({ enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
						// ensure watcher is started for future reuse
						ensurePositionWatchStarted();
					} catch (err) {
						if (info) info.textContent = 'Error getting location: ' + (err && err.message ? err.message : 'unknown');
						return;
					}
				}
				const lat = pos.coords.latitude, lng = pos.coords.longitude, acc = pos.coords.accuracy || 0;
				if (!window.map && typeof window.initializeMap === 'function') {
					try { window.initializeMap(); } catch (e) {}
				}
				if (!window.map) { if (info) info.textContent = 'Map not ready yet.'; return; }
				if (window.marker) { try { window.marker.setLatLng([lat, lng]); } catch (e) {} }
				else { try { window.marker = L.marker([lat, lng], { title: 'Your Location' }).addTo(window.map).bindPopup('You are here'); } catch (e) {} }
				try { window.map.setView([lat, lng], 16); } catch (e) {}
				if (info) info.textContent = `Lat: ${lat.toFixed(5)}, Lng: ${lng.toFixed(5)}, Accuracy: ${Math.round(acc)}m`;
			});
		}

 		
 		});
	
 	})();


