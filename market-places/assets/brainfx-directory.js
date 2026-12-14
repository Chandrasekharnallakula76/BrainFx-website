// BrainFX marketplace — public directory.
// Live data is served by the backend API (GET /api/profiles). Override the base
// URL by setting window.BRAINFX_API before this script loads.
const BRAINFX_API_BASE = (typeof window !== "undefined" && window.BRAINFX_API) || "https://brainfx-website-backend-610993990979.us-east4.run.app";

// Dummy data removed — the directory now shows API data only.
const brainfxBaseProfiles = [];

const profileStoreKey = "brainfxDirectoryProfiles";
const leadStoreKey = "brainfxOwnerLeads";
const $ = (selector, root=document) => root.querySelector(selector);
const $$ = (selector, root=document) => Array.from(root.querySelectorAll(selector));
const page = document.body.dataset.page || "find";
let activeFilter = "All";
let query = "";
let activeLeadProfileId = "";
const leafletState = new Map();

try {
  const params = new URLSearchParams(window.location.search);
  query = params.get("q") || "";
  activeFilter = params.get("filter") || "All";
} catch (error) {
  activeFilter = "All";
  query = "";
}

function escapeHtml(value){
  return String(value ?? "").replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}
function safeArray(value){
  if(Array.isArray(value)) return value.filter(Boolean);
  return String(value || "").split(",").map(item => item.trim()).filter(Boolean);
}
function initialsFromName(name){
  return String(name || "BF").replace(/^(dr|mr|mrs|ms|prof)\.?\s+/i, "").split(/\s+/).filter(Boolean).slice(0,2).map(part => part[0]).join("").toUpperCase() || "BF";
}
function normalizeProfile(profile, index=0){
  const fallback = brainfxBaseProfiles[index] || brainfxBaseProfiles[0] || {};
  return {
    ...fallback,
    ...profile,
    id: profile.id || fallback.id || `p${index + 1}`,
    type: profile.type === "clinic" ? "clinic" : "clinician",
    initials: profile.initials || initialsFromName(profile.name || fallback.name),
    specialties: safeArray(profile.specialties || fallback.specialties),
    languages: safeArray(profile.languages || fallback.languages),
    education: safeArray(profile.education || fallback.education),
    experienceList: safeArray(profile.experienceList || fallback.experienceList),
    services: safeArray(profile.services || fallback.services),
    team: safeArray(profile.team || fallback.team),
    // No default location: a pin is shown only where the profile's own place is known.
    lat: Number(profile.lat ?? fallback.lat ?? NaN),
    lng: Number(profile.lng ?? fallback.lng ?? NaN),
    rating: String(profile.rating || fallback.rating || "4.8"),
    reviews: Number(profile.reviews ?? fallback.reviews ?? 0),
    published: profile.published !== false
  };
}
// Directory data lives in memory only and comes from the API — no localStorage
// cache, so stale/dummy profiles can never linger between visits.
let inMemoryProfiles = [];
// Clear any cache left by older builds.
try { localStorage.removeItem(profileStoreKey); } catch (error) {}
function readStoredProfiles(){
  return inMemoryProfiles.map(normalizeProfile);
}
function writeStoredProfiles(profiles){
  inMemoryProfiles = (Array.isArray(profiles) ? profiles : []).map((profile, index) => normalizeProfile(profile, index));
}
function resetStoredProfiles(){
  inMemoryProfiles = [];
}
function loadPublicProfiles(){
  return readStoredProfiles().filter(profile => profile.published !== false);
}

let directoryProfiles = loadPublicProfiles();
window.directoryProfiles = directoryProfiles;
window.brainfxProfileStore = {
  baseProfiles: brainfxBaseProfiles,
  read: readStoredProfiles,
  write: writeStoredProfiles,
  reset: resetStoredProfiles,
  refreshPublic(){
    directoryProfiles = loadPublicProfiles();
    window.directoryProfiles = directoryProfiles;
    return directoryProfiles;
  }
};

function refreshPublicProfiles(){
  if(window.brainfxProfileStore){
    directoryProfiles = window.brainfxProfileStore.refreshPublic();
  }
}
function avatarData(p){
  const first = p.type === "clinic" ? "#0a0e2e" : "#0b5f95";
  const second = p.type === "clinic" ? "#1182cf" : "#5fb662";
  const label = escapeHtml(p.initials);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="1"><stop stop-color="${first}"/><stop offset="1" stop-color="${second}"/></linearGradient></defs><rect width="96" height="96" rx="48" fill="url(#g)"/><circle cx="48" cy="34" r="15" fill="rgba(255,255,255,.9)"/><path d="M20 82c4-20 19-31 28-31s24 11 28 31" fill="rgba(255,255,255,.88)"/><text x="48" y="57" text-anchor="middle" font-family="Arial,sans-serif" font-size="20" font-weight="800" fill="${first}">${label}</text></svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}
function byPage(){
  if(page === "clinicians") return directoryProfiles.filter(p => p.type === "clinician");
  if(page === "clinics") return directoryProfiles.filter(p => p.type === "clinic");
  return directoryProfiles;
}
function matchesFilter(profile, filter){
  if(filter === "All") return true;
  const normalized = String(filter || "").toLowerCase();
  if(profile.type === normalized) return true;
  if(normalized === "available" && /available/i.test(profile.availability)) return true;
  return profile.specialties.some(item => item.toLowerCase() === normalized) || profile.role.toLowerCase().includes(normalized) || profile.region.toLowerCase() === normalized;
}
function filteredProfiles(){
  refreshPublicProfiles();
  const q = query.trim().toLowerCase();
  return byPage().filter(p => {
    const text = [p.type,p.name,p.role,p.city,p.region,p.availability,p.verified,p.bio,p.approach,...p.specialties,...p.languages,...p.services,...(p.team || [])].join(" ").toLowerCase();
    return matchesFilter(p, activeFilter) && (!q || text.includes(q));
  });
}
function badgeText(p){
  return p.type === "clinic" ? "BrainFX Verified Clinic" : "BrainFX Verified Clinician";
}
// Short experience label from the API's free-text field, e.g. "14 years in rehab" -> "14 yrs".
function shortExperience(text){
  const t = String(text || "").trim();
  if(!t) return "";
  const m = t.match(/(\d+)\s*\+?\s*(years?|yrs?)/i) || t.match(/^(\d+)\b/);
  return m ? `${m[1]} yrs` : (t.length > 18 ? t.slice(0, 16).trim() + "…" : t);
}
function cardMarkup(p){
  const place = [p.city, p.region].filter(Boolean).join(", ");
  const exp = shortExperience(p.experience);
  const avail = p.availability || "";
  const open = /available|week|today/i.test(avail);
  const tags = p.specialties.slice(0,3);
  const more = p.specialties.length - tags.length;
  return `<article class="profile-card pc" data-id="${p.id}">
    <div class="pc-head">
      <div class="pc-avatar">${escapeHtml(p.initials)}</div>
      <div class="pc-id">
        <div class="pc-name">${escapeHtml(p.name)}<span class="pc-tick" title="${badgeText(p)}" aria-label="${badgeText(p)}"></span></div>
        <div class="pc-role">${escapeHtml(p.role || (p.type === "clinic" ? "Clinic" : "Clinician"))}</div>
      </div>
    </div>
    <div class="pc-stats">
      <div><span>Experience</span><strong>${escapeHtml(exp || "—")}</strong></div>
      <div><span>Availability</span><strong class="${open ? "on" : ""}">${escapeHtml(avail || "—")}</strong></div>
      <div><span>Languages</span><strong>${escapeHtml((p.languages || []).slice(0,2).join(", ") || "—")}</strong></div>
    </div>
    ${p.calendly || place ? `<div class="pc-meta">
      ${place ? `<span class="pc-loc">${escapeHtml(place)}</span>` : ""}
      ${p.calendly ? `<span class="pc-cal">Online booking</span>` : ""}
    </div>` : ""}
    ${tags.length ? `<div class="pc-tags">${tags.map(s => `<span>${escapeHtml(s)}</span>`).join("")}${more > 0 ? `<span class="pc-more">+${more}</span>` : ""}</div>` : ""}
    ${p.bio ? `<p class="pc-bio">${escapeHtml(p.bio)}</p>` : ""}
    <div class="pc-actions"><button class="btn ghost" type="button" data-action="profile" data-id="${p.id}">View profile</button><button class="btn green" type="button" data-action="book" data-id="${p.id}">Book</button></div>
  </article>`;
}
function resultMarkup(p){
  return `<div class="result-card" data-id="${p.id}">
    <div class="card-top"><img class="result-photo" src="${avatarData(p)}" alt="${escapeHtml(p.name)}"><div><div class="name">${escapeHtml(p.name)}</div><div class="role">${escapeHtml(p.role)}</div><div class="badge">${badgeText(p)}</div></div></div>
    <div class="chips">${p.specialties.slice(0,3).map(s => `<span class="chip">${escapeHtml(s)}</span>`).join("")}</div>
    <p class="bio">${escapeHtml(p.city)}, ${escapeHtml(p.region)}, ${escapeHtml(p.availability)}</p>
    <div class="card-actions"><button class="btn ghost" type="button" data-action="profile" data-id="${p.id}">View Profile</button><button class="btn green" type="button" data-action="book" data-id="${p.id}">Book</button></div>
  </div>`;
}
function renderDirectory(){
  const grid = $("#directoryGrid");
  if(!grid) return;
  const list = filteredProfiles();
  grid.innerHTML = list.length ? list.map(cardMarkup).join("") : `<div class="profile-card"><div class="name">No matching profiles</div><p class="bio">Try a different specialty, city, or name, or select All.</p></div>`;
  const count = $("#profileCount");
  if(count) count.textContent = String(list.length);
}
function markerIcon(profile){
  if(!window.L) return null;
  return L.divIcon({
    className:"leaflet-profile-pin-shell",
    html:`<div class="leaflet-profile-pin ${profile.type}"><img src="${avatarData(profile)}" alt="${escapeHtml(profile.name)}"></div>`,
    iconSize:[70,70],
    iconAnchor:[35,35],
    popupAnchor:[0,-34]
  });
}
function initLeafletMap(container){
  if(!container || !window.L) {
    if(container) {
      container.classList.add("map-unavailable");
      container.innerHTML = `<div class="map-fallback">Real map is loading. Search results are still available on the left.</div>`;
    }
    return null;
  }
  if(leafletState.has(container)) return leafletState.get(container);
  const map = L.map(container, {scrollWheelZoom:false, zoomControl:true, attributionControl:true});
  map.setView([49.5,-96.6], 4);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom:18,
    attribution:'&copy; OpenStreetMap contributors'
  }).addTo(map);
  const layer = L.layerGroup().addTo(map);
  const state = {map, layer};
  leafletState.set(container, state);
  setTimeout(() => map.invalidateSize(), 80);
  return state;
}
/* ---- Place lookup: profile city/province -> map coordinates ----
   Uses OpenStreetMap's Nominatim search (same provider as the map tiles).
   Each place is looked up once, then cached in this browser. Requests run
   one at a time, at most one per second, per Nominatim's usage policy. */
const geoCacheKey = "brainfxGeoCacheV2";
let geoCache = {};
try { geoCache = JSON.parse(localStorage.getItem(geoCacheKey) || "{}") || {}; } catch (error) { geoCache = {}; }
const geoPending = new Set();
const geoQueue = [];
let geoBusy = false;
function placeKey(p){
  return [p.city, p.region].map(v => String(v || "").trim().toLowerCase()).filter(Boolean).join("|");
}
function profileCoords(p){
  if(Number.isFinite(p.lat) && Number.isFinite(p.lng)) return [p.lat, p.lng];
  const hit = geoCache[placeKey(p)];
  return Array.isArray(hit) && Number.isFinite(hit[0]) && Number.isFinite(hit[1]) ? hit : null;
}
function queueGeocode(list){
  list.forEach(p => {
    const key = placeKey(p);
    if(!key || !p.city || key in geoCache || geoPending.has(key) || profileCoords(p)) return;
    geoPending.add(key);
    geoQueue.push({key, city:String(p.city).trim(), region:String(p.region || "").trim()});
  });
  runGeoQueue();
}
async function runGeoQueue(){
  if(geoBusy || !geoQueue.length) return;
  geoBusy = true;
  let found = false;
  while(geoQueue.length){
    const {key, city, region} = geoQueue.shift();
    try {
      // Structured search: city + province/state first; if the province does not
      // match (e.g. a typo or the wrong state), fall back to the city alone.
      const lookup = async params => {
        const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&${params}`, {headers:{Accept:"application/json"}});
        const rows = res.ok ? await res.json() : [];
        return rows && rows[0];
      };
      let hit = region ? await lookup(`city=${encodeURIComponent(city)}&state=${encodeURIComponent(region)}`) : null;
      if(!hit){
        if(region) await new Promise(r => setTimeout(r, 1100));
        hit = await lookup(`city=${encodeURIComponent(city)}`);
      }
      // Store misses as null so an unknown place is not looked up again.
      geoCache[key] = hit ? [Number(hit.lat), Number(hit.lon)] : null;
      if(hit) found = true;
      try { localStorage.setItem(geoCacheKey, JSON.stringify(geoCache)); } catch (error) {}
    } catch (error) {
      // Network problem: leave it uncached so it is retried on the next visit.
    }
    geoPending.delete(key);
    if(geoQueue.length) await new Promise(r => setTimeout(r, 1100));
  }
  geoBusy = false;
  if(found) renderLeafletMaps(filteredProfiles());
}
function renderLeafletMaps(list){
  queueGeocode(list);
  $$(".real-map").forEach(container => {
    const state = initLeafletMap(container);
    if(!state) return;
    state.layer.clearLayers();
    const located = list.map(profile => ({profile, at:profileCoords(profile)}))
      .filter(item => item.at)
      .map(({profile, at}) => ({...profile, lat:at[0], lng:at[1]}));
    located.forEach(profile => {
      const marker = L.marker([profile.lat, profile.lng], {icon:markerIcon(profile), keyboard:true, title:profile.name});
      marker.on("click", () => openProfile(profile.id));
      marker.bindTooltip(`<strong>${escapeHtml(profile.name)}</strong><br>${escapeHtml(profile.city)}`, {direction:"top", offset:[0,-28], opacity:.96});
      marker.addTo(state.layer);
    });
    if(located.length === 1){
      state.map.setView([located[0].lat, located[0].lng], 10, {animate:true});
    } else if(located.length > 1){
      const bounds = L.latLngBounds(located.map(profile => [profile.lat, profile.lng]));
      state.map.fitBounds(bounds.pad(.22), {maxZoom:8, animate:true});
    } else {
      state.map.setView([49.5,-96.6], 4);
    }
    setTimeout(() => state.map.invalidateSize(), 80);
  });
}
function renderMap(){
  const list = filteredProfiles();
  const results = $("#mapResults");
  if(results) results.innerHTML = list.length ? list.map(resultMarkup).join("") : `<div class="result-card"><div class="name">No matching profiles</div><p class="bio">Clear the search or select All to see every profile.</p></div>`;
  const count = $("#mapCount");
  if(count) count.textContent = String(list.length);
  const total = $("#totalProfiles");
  if(total) total.textContent = String(directoryProfiles.length);
  const available = $("#availableProfiles");
  if(available) available.textContent = String(list.filter(p => /available/i.test(p.availability)).length);
  renderLeafletMaps(list);
}
function render(){
  renderDirectory();
  renderMap();
}
function profileModalMarkup(p){
  return `<div class="modal-head">
    <div class="avatar">${escapeHtml(p.initials)}</div>
    <div><div class="badge">${escapeHtml(p.verified)}</div><h3>${escapeHtml(p.name)}</h3><p>${escapeHtml(p.role)}, ${escapeHtml(p.city)}, ${escapeHtml(p.region)}, ${escapeHtml(p.availability)}</p></div>
    <button class="close" type="button" data-action="close" aria-label="Close profile">&times;</button>
  </div>
  <div class="modal-body">
    <div>
      <div class="block"><h4>${p.type === "clinic" ? "Clinic profile" : "Clinician profile"}</h4><p>${escapeHtml(p.bio)}</p><p style="margin-top:10px">${escapeHtml(p.approach)}</p></div>
      <div class="block" style="margin-top:14px"><h4>${p.type === "clinic" ? "Verification and background" : "Education and credentials"}</h4><ul>${p.education.map(x => `<li>${escapeHtml(x)}</li>`).join("")}</ul></div>
      <div class="block" style="margin-top:14px"><h4>Experience</h4><ul>${p.experienceList.map(x => `<li>${escapeHtml(x)}</li>`).join("")}</ul></div>
      ${p.team && p.team.length ? `<div class="block" style="margin-top:14px"><h4>Clinic team</h4><ul>${p.team.map(x => `<li>${escapeHtml(x)}</li>`).join("")}</ul></div>` : ""}
    </div>
    <div>
      <div class="block"><h4>Specialties</h4><div class="chips">${p.specialties.map(x => `<span class="chip">${escapeHtml(x)}</span>`).join("")}</div></div>
      <div class="block" style="margin-top:14px"><h4>Services</h4><ul>${p.services.map(x => `<li>${escapeHtml(x)}</li>`).join("")}</ul></div>
      <div class="block calendly-box" style="margin-top:14px"><h4>Availability</h4><p>Send a short request and the provider will follow up to confirm a time.</p><div class="slot"><span>Next available</span><strong>${escapeHtml(p.availability)}</strong></div><div class="slot"><span>Session</span><strong>60 min</strong></div><button class="btn green" type="button" data-action="book" data-id="${p.id}" style="margin-top:14px;width:100%">Request a booking</button></div>
    </div>
  </div>
  <div class="modal-actions"><button class="btn ghost" type="button" data-action="close">Close</button><button class="btn green" type="button" data-action="book" data-id="${p.id}">Book ${p.type === "clinic" ? "Clinic" : "Clinician"}</button></div>`;
}
function openProfile(id){
  const p = directoryProfiles.find(item => item.id === id);
  if(!p || !$("#profileContent") || !$("#profileModal")) return;
  $("#profileContent").innerHTML = profileModalMarkup(p);
  $("#profileModal").classList.add("open");
  document.body.style.overflow = "hidden";
}
function closeProfile(){
  $("#profileModal")?.classList.remove("open");
  document.body.style.overflow = "";
}
function readLeads(){
  try { return JSON.parse(localStorage.getItem(leadStoreKey) || "[]"); }
  catch (error) { return []; }
}
function writeLeads(leads){
  localStorage.setItem(leadStoreKey, JSON.stringify(leads));
}
function submitNetlifyLead(lead){
  if(!document.querySelector('form[name="brainfx-lead"]')) return;
  const payload = new URLSearchParams();
  payload.set("form-name", "brainfx-lead");
  Object.entries({
    id:lead.id, createdAt:lead.createdAt, status:lead.status, priority:lead.priority, patientName:lead.patientName,
    email:lead.email, phone:lead.phone, need:lead.need, message:lead.message, source:lead.source, profileName:lead.profileName,
    profileType:lead.profileType, profileRole:lead.profileRole, location:lead.location, availability:lead.availability, calendly:lead.calendly
  }).forEach(([key, value]) => payload.set(key, value || ""));
  fetch("/", {method:"POST", headers:{"Content-Type":"application/x-www-form-urlencoded"}, body:payload.toString()}).catch(() => {});
}
function leadId(){
  return `BFX-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2,6).toUpperCase()}`;
}
function isValidEmail(value){
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim());
}
function ensureLeadModal(){
  if($("#leadModal")) return;
  document.body.insertAdjacentHTML("beforeend", `<div class="modal lead-modal" id="leadModal">
    <div class="modal-scrim" data-action="lead-close"></div>
    <div class="modal-card lead-card"><div id="leadContent"></div></div>
  </div>`);
}
function leadModalMarkup(p){
  return `<form id="leadForm">
    <div class="modal-head">
      <div class="avatar">${escapeHtml(p.initials)}</div>
      <div><div class="badge">${badgeText(p)}</div><h3>Request a booking</h3><p>${escapeHtml(p.name)}, ${escapeHtml(p.availability)}</p></div>
      <button class="close" type="button" data-action="lead-close" aria-label="Close booking form">&times;</button>
    </div>
    <div class="lead-body">
      <div class="lead-profile"><div class="avatar" style="width:48px;height:48px;border-radius:14px;font-size:14px">${escapeHtml(p.initials)}</div><div><strong>${escapeHtml(p.name)}</strong><span>${escapeHtml(p.role)}, ${escapeHtml(p.city)}, ${escapeHtml(p.region)}</span></div></div>
      <p class="lead-note">Share your details and the provider will contact you to confirm a time.</p>
      <div class="lead-error" id="leadError">Please enter your name and a valid email address.</div>
      <div class="lead-grid">
        <div class="field"><label for="leadName">Full name</label><input id="leadName" name="name" autocomplete="name" required></div>
        <div class="field"><label for="leadEmail">Email</label><input id="leadEmail" name="email" type="email" autocomplete="email" required></div>
      </div>
      <div class="lead-grid">
        <div class="field"><label for="leadPhone">Phone (optional)</label><input id="leadPhone" name="phone" autocomplete="tel"></div>
        <div class="field"><label for="leadNeed">Primary need</label><select id="leadNeed" name="need"><option>Assessment</option><option>Concussion</option><option>Stroke</option><option>ABI</option><option>Dementia</option><option>Clinic referral</option></select></div>
      </div>
      <div class="field"><label for="leadMessage">Message (optional)</label><textarea id="leadMessage" name="message" placeholder="Tell us about your needs, preferred timing, or referral details."></textarea></div>
    </div>
    <div class="modal-actions"><button class="btn ghost" type="button" data-action="lead-close">Cancel</button><button class="btn green" type="submit">Send request</button></div>
  </form>`;
}
function openLeadCapture(id){
  const p = directoryProfiles.find(item => item.id === id);
  if(!p) return;
  ensureLeadModal();
  activeLeadProfileId = id;
  closeProfile();
  $("#leadContent").innerHTML = leadModalMarkup(p);
  $("#leadModal").classList.add("open");
  document.body.style.overflow = "hidden";
  setTimeout(() => $("#leadName")?.focus(), 30);
}
function closeLeadCapture(){
  $("#leadModal")?.classList.remove("open");
  activeLeadProfileId = "";
  document.body.style.overflow = "";
}
function saveLeadFromForm(form){
  const p = directoryProfiles.find(item => item.id === activeLeadProfileId);
  if(!p) return false;
  const data = new FormData(form);
  const name = String(data.get("name") || "").trim();
  const email = String(data.get("email") || "").trim();
  if(!name || !isValidEmail(email)){
    $("#leadError")?.classList.add("show");
    return false;
  }
  const lead = {
    id:leadId(),
    createdAt:new Date().toISOString(),
    status:"New",
    priority:/available/i.test(p.availability) ? "High" : "Normal",
    patientName:name,
    email,
    phone:String(data.get("phone") || "").trim(),
    need:String(data.get("need") || "").trim(),
    message:String(data.get("message") || "").trim(),
    source:document.title || "BrainFX directory",
    profileId:p.id,
    profileName:p.name,
    profileType:p.type,
    profileRole:p.role,
    location:`${p.city}, ${p.region}`,
    availability:p.availability,
    calendly:p.calendly,
    activity:[`${new Date().toLocaleString()} Lead captured from ${document.title || "directory"}`]
  };
  const leads = readLeads();
  leads.unshift(lead);
  writeLeads(leads);
  submitNetlifyLead(lead);
  showLeadSuccess(p, lead);
  return true;
}
function showLeadSuccess(p, lead){
  const box = $("#leadContent");
  if(!box) return;
  box.innerHTML = `<div class="lead-success" role="status" aria-live="polite">
    <button class="ls-close" type="button" data-action="lead-close" aria-label="Close">&times;</button>
    <div class="ls-check" aria-hidden="true">
      <svg viewBox="0 0 52 52"><circle class="ls-ring" cx="26" cy="26" r="24"/><path class="ls-tick" d="M15 27l7.5 7.5L38 19"/></svg>
    </div>
    <h3>Request sent</h3>
    <p>Thanks, ${escapeHtml(lead.patientName.split(" ")[0])}. ${escapeHtml(p.name)} will contact you at <strong>${escapeHtml(lead.email)}</strong> to confirm a time.</p>
    <div class="ls-summary">
      <div><span>Provider</span><strong>${escapeHtml(p.name)}</strong></div>
      <div><span>Need</span><strong>${escapeHtml(lead.need || "General")}</strong></div>
      <div><span>Reference</span><strong>${escapeHtml(lead.id)}</strong></div>
    </div>
    <button class="btn green ls-done" type="button" data-action="lead-close">Done</button>
  </div>`;
  setTimeout(() => box.querySelector(".ls-done")?.focus(), 60);
}
function showToast(message){
  const toast = $("#toast");
  if(!toast) return;
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2600);
}
function setFilter(filterValue){
  activeFilter = filterValue || "All";
  $$("[data-filter]").forEach(btn => btn.classList.toggle("on", btn.dataset.filter === activeFilter));
  render();
}
function setQuery(value, source){
  query = value || "";
  $$("[data-search]").forEach(input => { if(input !== source) input.value = query; });
  render();
}

document.addEventListener("click", event => {
  const action = event.target.closest("[data-action]");
  if(action){
    const id = action.dataset.id;
    if(action.dataset.action === "profile") openProfile(id);
    if(action.dataset.action === "book") openLeadCapture(id);
    if(action.dataset.action === "close") closeProfile();
    if(action.dataset.action === "lead-close") closeLeadCapture();
  }
  if(event.target.classList.contains("modal-scrim")){
    closeLeadCapture();
    closeProfile();
  }
  const filter = event.target.closest("[data-filter]");
  if(filter) setFilter(filter.dataset.filter);
});
document.addEventListener("input", event => {
  if(event.target.matches("[data-search]")) setQuery(event.target.value, event.target);
});
document.addEventListener("keydown", event => {
  if(event.key === "Escape"){
    closeLeadCapture();
    closeProfile();
  }
});
document.addEventListener("submit", event => {
  if(event.target.matches("#leadForm")){
    event.preventDefault();
    saveLeadFromForm(event.target);
  }
});
$("#resetSearch")?.addEventListener("click", () => {
  setQuery("");
  setFilter("All");
  $$("[data-search]").forEach(input => input.value = "");
});
$$("[data-search]").forEach(input => { input.value = query; });
$$("[data-filter]").forEach(btn => btn.classList.toggle("on", btn.dataset.filter === activeFilter));
render();
window.addEventListener("resize", () => {
  leafletState.forEach(state => state.map.invalidateSize());
});


/* ---- Load the live directory from the BrainFX backend API ---- */
// Map a backend profile record to the shape the directory cards expect.
function mapApiProfile(p){
  return {
    id: p._id || p.id,
    type: /clinic/i.test(p.profileType || "") && !/individual|clinician/i.test(p.profileType || "") ? "clinic" : "clinician",
    name: p.displayName || p.contactName || "",
    role: p.role || "",
    city: p.city || "",
    region: p.province || "",
    availability: p.availability || "",
    specialties: p.specialties || [],
    languages: p.languages || [],
    bio: p.shortDescription || "",
    experience: typeof p.experience === "string" ? p.experience : "",
    education: p.education ? (Array.isArray(p.education) ? p.education : [p.education]) : [],
    experienceList: p.experience ? (Array.isArray(p.experience) ? p.experience : [p.experience]) : [],
    services: typeof p.services === "string" ? p.services.split(",").map(s => s.trim()).filter(Boolean) : (Array.isArray(p.services) ? p.services : []),
    calendly: p.calendlyLink || "",
    verified: (/clinic/i.test(p.profileType || "")) ? "BrainFX Verified Clinic" : "BrainFX Verified",
    published: true
  };
}
async function bootProfilesFromApi(){
  try {
    // Only approved profiles are shown publicly.
    const res = await fetch(`${BRAINFX_API_BASE}/api/profiles?status=approved&limit=100`, { headers:{ Accept:"application/json" } });
    if(!res.ok) return;
    const data = await res.json();
    const rows = (data && Array.isArray(data.data)) ? data.data : [];
    writeStoredProfiles(rows.map(mapApiProfile));
    refreshPublicProfiles();
    render();
  } catch (error) {
    console.warn("BrainFX API unavailable — directory is empty until the API is reachable.", error);
  }
}
bootProfilesFromApi();
