'use strict';

// ═══════════════════════════════════════════════════════════════
// STATE
// ═══════════════════════════════════════════════════════════════
const S = {
    wines: [],
    filters: { color: '', search: '', sort: 'created_at' },
    currentId: null,
    cameraStream: null,
    imageData: null,
};

// ═══════════════════════════════════════════════════════════════
// UTILS
// ═══════════════════════════════════════════════════════════════
const $ = (id) => document.getElementById(id);
const esc = (s) => s == null ? '' : String(s)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/'/g,'&#x27;');

let _toastTimer;
function toast(msg, type = 'success') {
    clearTimeout(_toastTimer);
    const el = $('toast');
    el.textContent = msg;
    el.className = `toast show ${type}`;
    _toastTimer = setTimeout(() => el.className = 'toast', 3500);
}

// ═══════════════════════════════════════════════════════════════
// API
// ═══════════════════════════════════════════════════════════════
const api = {
    async req(method, url, body) {
        const opts = { method, headers: {} };
        if (body) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
        const res = await fetch(url, opts);
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || `Erreur ${res.status}`);
        return json;
    },
    get: (url) => api.req('GET', url),
    post: (url, b) => api.req('POST', url, b),
    put: (url, b) => api.req('PUT', url, b),
    del: (url) => api.req('DELETE', url),
};

// ═══════════════════════════════════════════════════════════════
// WINE GRID
// ═══════════════════════════════════════════════════════════════
async function loadWines() {
    const p = new URLSearchParams();
    if (S.filters.color)  p.set('color', S.filters.color);
    if (S.filters.search) p.set('search', S.filters.search);
    if (S.filters.sort)   p.set('sort', S.filters.sort);
    try {
        S.wines = await api.get(`/api/wines?${p}`);
        renderGrid();
    } catch (e) { toast(e.message, 'error'); }
}

const COLOR_ICON = { rouge: '🔴', blanc: '⚪', rosé: '🌸', pétillant: '✨', autre: '⚫' };

function renderGrid() {
    const grid = $('wineGrid');
    if (!S.wines.length) {
        grid.innerHTML = `
        <div class="empty-state">
            <div class="empty-icon">🍷</div>
            <h3>Cave vide</h3>
            <p>Ajoutez votre premier vin ou modifiez les filtres de recherche.</p>
            <button class="btn-primary" id="btnEmptyAdd">
                <svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                Ajouter un vin
            </button>
        </div>`;
        $('btnEmptyAdd')?.addEventListener('click', openAddModal);
        return;
    }

    grid.innerHTML = S.wines.map(w => {
        const stars = w.rating ? '★'.repeat(w.rating) + '☆'.repeat(5 - w.rating) : '';
        const img = w.image_data
            ? `<img src="${esc(w.image_data)}" alt="${esc(w.name)}" loading="lazy">`
            : `<div class="card-no-img">🍷</div>`;
        return `
        <article class="wine-card" data-id="${w.id}" tabindex="0" role="button" aria-label="${esc(w.name)}">
            <div class="card-img">${img}
                ${w.color ? `<span class="color-dot ${esc(w.color)}">${COLOR_ICON[w.color] || ''}</span>` : ''}
            </div>
            <div class="card-body">
                <div class="card-name">${esc(w.name)}</div>
                ${w.appellation ? `<div class="card-app">${esc(w.appellation)}</div>` : ''}
                <div class="card-meta">
                    <span class="card-vintage">${w.vintage || '—'}</span>
                    <span class="card-qty">${w.quantity ?? 1} btl</span>
                    ${stars ? `<span class="card-stars">${stars}</span>` : ''}
                </div>
            </div>
        </article>`;
    }).join('');

    grid.querySelectorAll('.wine-card').forEach(c => {
        c.addEventListener('click', () => openDetail(+c.dataset.id));
        c.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') openDetail(+c.dataset.id); });
    });
}

// ═══════════════════════════════════════════════════════════════
// DETAIL MODAL
// ═══════════════════════════════════════════════════════════════
function openDetail(id) {
    const w = S.wines.find(x => x.id === id);
    if (!w) return;
    S.currentId = id;

    $('detailName').textContent = w.name;

    const badge = (cls, txt) => `<span class="badge ${cls}">${esc(txt)}</span>`;
    const field = (label, val) => val ? `<div class="dfield"><label>${label}</label><span>${esc(String(val))}</span></div>` : '';
    const stars = w.rating ? `<span class="detail-stars">${'★'.repeat(w.rating)}${'☆'.repeat(5 - w.rating)}</span>` : '';

    $('detailBody').innerHTML = `
        ${w.image_data ? `<img src="${esc(w.image_data)}" class="detail-img" alt="${esc(w.name)}">` : ''}
        <div class="detail-badges">
            ${w.color ? badge(w.color, w.color) : ''}
            ${w.vintage ? badge('vintage', w.vintage) : ''}
            ${stars}
        </div>
        ${w.appellation ? `<div class="detail-app">${esc(w.appellation)}</div>` : ''}
        <div class="detail-grid">
            ${field('Vigneron', w.vigneron)}
            ${field('Région', w.region)}
            ${field('Pays', w.country)}
            ${field('Cépage', w.grape_variety)}
            ${w.quantity != null ? field('Quantité', `${w.quantity} bouteille${w.quantity > 1 ? 's' : ''}`) : ''}
            ${w.price ? field('Prix', `${parseFloat(w.price).toFixed(2)} €`) : ''}
        </div>
        ${w.notes ? `<div class="detail-notes">${esc(w.notes)}</div>` : ''}
    `;
    openModal('modalDetail');
}

$('btnEditDetail').addEventListener('click', () => {
    closeModal('modalDetail');
    openEditModal(S.currentId);
});

$('btnDeleteDetail').addEventListener('click', async () => {
    if (!S.currentId) return;
    const w = S.wines.find(x => x.id === S.currentId);
    if (!confirm(`Supprimer "${w?.name}" de votre cave ?`)) return;
    try {
        await api.del(`/api/wines/${S.currentId}`);
        toast('Vin supprimé de la cave');
        closeModal('modalDetail');
        await loadWines();
    } catch (e) { toast(e.message, 'error'); }
});

// ═══════════════════════════════════════════════════════════════
// ADD / EDIT MODAL
// ═══════════════════════════════════════════════════════════════
function openAddModal() {
    resetForm();
    $('modalTitle').textContent = 'Ajouter un vin';
    $('wineId').value = '';
    openModal('modalWine');
}

async function openEditModal(id) {
    try {
        const w = await api.get(`/api/wines/${id}`);
        resetForm();
        $('modalTitle').textContent = 'Modifier le vin';
        $('wineId').value = w.id;
        $('wineName').value        = w.name || '';
        $('wineColor').value       = w.color || '';
        $('wineVintage').value     = w.vintage || '';
        $('wineAppellation').value = w.appellation || '';
        $('wineVigneron').value    = w.vigneron || '';
        $('wineRegion').value      = w.region || '';
        $('wineCountry').value     = w.country || '';
        $('wineGrape').value       = w.grape_variety || '';
        $('wineQuantity').value    = w.quantity ?? 1;
        $('winePrice').value       = w.price || '';
        $('wineNotes').value       = w.notes || '';
        setStars(w.rating || 0);
        if (w.image_data) setPreview(w.image_data);
        openModal('modalWine');
    } catch (e) { toast(e.message, 'error'); }
}

function resetForm() {
    $('wineForm').reset();
    $('wineId').value = '';
    S.imageData = null;
    $('capturedImage').style.display = 'none';
    $('capturedImage').src = '';
    $('photoPh').style.display = 'flex';
    $('photoThumb').classList.remove('has-img');
    $('btnAnalyze').style.display = 'none';
    $('cameraSection').style.display = 'none';
    $('aiStatus').style.display = 'none';
    setStars(0);
    stopCamera();
}

// Form submit
$('wineForm').addEventListener('submit', async e => {
    e.preventDefault();
    const id = $('wineId').value;
    const data = {
        name:         $('wineName').value.trim(),
        color:        $('wineColor').value,
        vintage:      $('wineVintage').value  ? parseInt($('wineVintage').value)   : null,
        appellation:  $('wineAppellation').value.trim(),
        vigneron:     $('wineVigneron').value.trim(),
        region:       $('wineRegion').value.trim(),
        country:      $('wineCountry').value.trim(),
        grape_variety:$('wineGrape').value.trim(),
        quantity:     parseInt($('wineQuantity').value) || 1,
        price:        $('winePrice').value   ? parseFloat($('winePrice').value)    : null,
        notes:        $('wineNotes').value.trim(),
        rating:       $('wineRating').value  ? parseInt($('wineRating').value)     : null,
        image_data:   S.imageData || null,
    };
    const btn = $('btnSubmit');
    btn.disabled = true; btn.textContent = 'Enregistrement…';
    try {
        if (id) {
            await api.put(`/api/wines/${id}`, data);
            toast('Vin modifié avec succès');
        } else {
            await api.post('/api/wines', data);
            toast('Vin ajouté à la cave');
        }
        closeModal('modalWine');
        await loadWines();
    } catch (e) { toast(e.message, 'error'); }
    finally {
        btn.disabled = false;
        btn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/></svg>Enregistrer';
    }
});

// ═══════════════════════════════════════════════════════════════
// CAMERA
// ═══════════════════════════════════════════════════════════════
$('btnCamera').addEventListener('click', async () => {
    try {
        S.cameraStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'environment', width: { ideal: 1280 } }
        });
        $('cameraStream').srcObject = S.cameraStream;
        $('cameraSection').style.display = 'block';
        $('cameraSection').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch {
        toast('Impossible d\'accéder à la caméra. Vérifiez les permissions.', 'error');
    }
});

$('btnCapture').addEventListener('click', () => {
    const video = $('cameraStream');
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    setPreview(canvas.toDataURL('image/jpeg', 0.85));
    stopCamera();
    $('cameraSection').style.display = 'none';
});

$('btnCancelCamera').addEventListener('click', () => {
    stopCamera();
    $('cameraSection').style.display = 'none';
});

function stopCamera() {
    S.cameraStream?.getTracks().forEach(t => t.stop());
    S.cameraStream = null;
    $('cameraStream').srcObject = null;
}

// ═══════════════════════════════════════════════════════════════
// FILE UPLOAD
// ═══════════════════════════════════════════════════════════════
$('btnUpload').addEventListener('click', () => $('fileInput').click());
$('fileInput').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { toast('Image trop lourde (max 10 Mo)', 'error'); return; }
    const reader = new FileReader();
    reader.onload = ev => setPreview(ev.target.result);
    reader.readAsDataURL(file);
    e.target.value = '';
});

function setPreview(dataUrl) {
    S.imageData = dataUrl;
    const img = $('capturedImage');
    img.src = dataUrl;
    img.style.display = 'block';
    $('photoPh').style.display = 'none';
    $('photoThumb').classList.add('has-img');
    $('btnAnalyze').style.display = 'flex';
}

// ═══════════════════════════════════════════════════════════════
// AI ANALYSIS
// ═══════════════════════════════════════════════════════════════
$('btnAnalyze').addEventListener('click', async () => {
    if (!S.imageData) return;
    $('aiStatus').style.display = 'flex';
    $('btnAnalyze').disabled = true;
    try {
        const info = await api.post('/api/analyze-image', { image_data: S.imageData });
        if ($('wineName').value === '' && info.name) $('wineName').value = info.name;
        if (info.appellation)   $('wineAppellation').value  = info.appellation;
        if (info.color)         $('wineColor').value         = info.color;
        if (info.vintage)       $('wineVintage').value       = info.vintage;
        if (info.vigneron)      $('wineVigneron').value      = info.vigneron;
        if (info.region)        $('wineRegion').value        = info.region;
        if (info.country)       $('wineCountry').value       = info.country;
        if (info.grape_variety) $('wineGrape').value         = info.grape_variety;
        toast('Analyse terminée ! Vérifiez les informations.', 'info');
    } catch (e) { toast(e.message || 'Impossible d\'analyser l\'image', 'error'); }
    finally {
        $('aiStatus').style.display = 'none';
        $('btnAnalyze').disabled = false;
    }
});

// ═══════════════════════════════════════════════════════════════
// STARS
// ═══════════════════════════════════════════════════════════════
function setStars(val) {
    document.querySelectorAll('.star').forEach(s =>
        s.classList.toggle('on', +s.dataset.v <= val)
    );
    $('wineRating').value = val || '';
}

document.querySelectorAll('.star').forEach(s => {
    s.addEventListener('click', () => {
        const v = +s.dataset.v;
        setStars(v === +$('wineRating').value ? 0 : v);
    });
    s.addEventListener('mouseenter', () =>
        document.querySelectorAll('.star').forEach(x => x.classList.toggle('on', +x.dataset.v <= +s.dataset.v))
    );
    s.addEventListener('mouseleave', () => setStars(+$('wineRating').value || 0));
});

// ═══════════════════════════════════════════════════════════════
// NAVIGATION
// ═══════════════════════════════════════════════════════════════
document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
        document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const view = btn.dataset.view;
        document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
        $(`view${view[0].toUpperCase() + view.slice(1)}`).classList.add('active');
        if (view === 'stats') await loadStats();
    });
});

// ═══════════════════════════════════════════════════════════════
// FILTERS
// ═══════════════════════════════════════════════════════════════
let _debounce;
$('searchInput').addEventListener('input', () => {
    clearTimeout(_debounce);
    _debounce = setTimeout(() => { S.filters.search = $('searchInput').value; loadWines(); }, 280);
});

document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
        document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        S.filters.color = tab.dataset.color;
        loadWines();
    });
});

$('sortSelect').addEventListener('change', () => { S.filters.sort = $('sortSelect').value; loadWines(); });

// ═══════════════════════════════════════════════════════════════
// MODALS
// ═══════════════════════════════════════════════════════════════
function openModal(id) {
    $(id).classList.add('open');
    document.body.style.overflow = 'hidden';
}
function closeModal(id) {
    $(id).classList.remove('open');
    document.body.style.overflow = '';
    if (id === 'modalWine') stopCamera();
}

// Wire all open/close triggers
$('btnAddWine').addEventListener('click', openAddModal);
$('btnImport').addEventListener('click', () => { resetImport(); openModal('modalImport'); });

document.addEventListener('click', e => {
    const close = e.target.closest('[data-close]');
    if (close) closeModal(close.dataset.close);
});

document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    ['modalWine', 'modalDetail', 'modalImport'].forEach(id => { if ($(id).classList.contains('open')) closeModal(id); });
});

// ═══════════════════════════════════════════════════════════════
// STATS
// ═══════════════════════════════════════════════════════════════
async function loadStats() {
    try {
        const s = await api.get('/api/stats');
        $('statTotalBottles').textContent = s.total_bottles ?? 0;
        $('statTotalWines').textContent   = s.total_wines ?? 0;
        $('statAvgRating').textContent    = s.avg_rating ? `${s.avg_rating}/5` : '—';
        renderBar($('colorChart'),   s.by_color,   d => d.bottles || d.count, d => d.color || 'autre', d => { const L = {rouge:'Rouge',blanc:'Blanc',rosé:'Rosé',pétillant:'Pétillant',autre:'Autre'}; return L[d.color] || 'Inconnu'; });
        renderBar($('countryChart'), s.by_country, d => d.count, () => 'country', d => d.country || 'Inconnu');
    } catch (e) { toast(e.message, 'error'); }
}

function renderBar(container, data, valFn, classFn, labelFn) {
    if (!data?.length) { container.innerHTML = '<p class="no-data">Aucune donnée</p>'; return; }
    const max = Math.max(...data.map(valFn));
    container.innerHTML = data.map(d => `
        <div class="chart-row">
            <div class="chart-lbl">${esc(labelFn(d))}</div>
            <div class="chart-track"><div class="chart-fill ${esc(classFn(d))}" style="width:${max ? (valFn(d)/max*100) : 0}%"></div></div>
            <div class="chart-val">${valFn(d)}</div>
        </div>`).join('');
}

// ═══════════════════════════════════════════════════════════════
// EXCEL IMPORT
// ═══════════════════════════════════════════════════════════════
function resetImport() {
    showImportStep(1);
    $('xlsxInput').value = '';
    $('dropZone').classList.remove('drag-over');
}

function showImportStep(n) {
    [1, 2, 3].forEach(i => $(`importStep${i}`).style.display = i === n ? 'block' : 'none');
}

async function doImport(file) {
    if (!file) return;
    if (!file.name.match(/\.(xlsx|xls)$/i)) { toast('Format invalide. Utilisez un fichier .xlsx', 'error'); return; }

    showImportStep(2);

    const fd = new FormData();
    fd.append('file', file);

    try {
        const res = await fetch('/api/import-excel', { method: 'POST', body: fd });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Erreur import');

        const errHtml = data.errors?.length
            ? `<div class="import-errors"><strong>${data.errors.length} ligne(s) ignorée(s) :</strong><ul>${data.errors.map(e => `<li>Ligne ${e.ligne} — ${esc(e.raison)}</li>`).join('')}</ul></div>`
            : '';

        $('importResult').innerHTML = `
            <div class="import-success">
                <svg viewBox="0 0 24 24"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
                <div>
                    <strong>${data.imported} vin(s) importé(s)</strong>
                    ${data.skipped ? `<p>${data.skipped} ligne(s) vide(s) ignorée(s)</p>` : ''}
                </div>
            </div>
            ${errHtml}`;

        showImportStep(3);
        await loadWines();
        toast(data.message, data.errors?.length ? 'info' : 'success');
    } catch (e) {
        $('importResult').innerHTML = `<div class="import-err-box"><strong>Erreur :</strong> ${esc(e.message)}</div>`;
        showImportStep(3);
        toast(e.message, 'error');
    }
}

$('xlsxInput').addEventListener('change', e => { doImport(e.target.files[0]); e.target.value = ''; });
$('btnImportAnother').addEventListener('click', resetImport);

// Drag & drop
const dz = $('dropZone');
dz.addEventListener('dragover',  e => { e.preventDefault(); dz.classList.add('drag-over'); });
dz.addEventListener('dragleave', ()  => dz.classList.remove('drag-over'));
dz.addEventListener('drop',      e  => {
    e.preventDefault();
    dz.classList.remove('drag-over');
    doImport(e.dataTransfer.files[0]);
});

// ═══════════════════════════════════════════════════════════════
// INIT
// ═══════════════════════════════════════════════════════════════
loadWines();
