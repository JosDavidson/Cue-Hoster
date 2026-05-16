// ═══════════════════════════════════════════════
//  Firebase Configuration
// ═══════════════════════════════════════════════
const firebaseConfig = {
    apiKey: "AIzaSyBfNuoS8Z0hL4yUZrk6R4-dXINCv9v_wAE",
    authDomain: "cue-5apr26.firebaseapp.com",
    databaseURL: "https://cue-5apr26-default-rtdb.firebaseio.com",
    projectId: "cue-5apr26",
    storageBucket: "cue-5apr26.firebasestorage.app",
    messagingSenderId: "545006876630",
    appId: "1:545006876630:web:cf1b6af846b0518a221677",
    measurementId: "G-LWL062MC4T"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.database();

function sendCommand(action, payload = {}) {
    db.ref('projectorCommand').set({
        action,
        ...payload,
        timestamp: Date.now()
    }).catch(error => {
        console.error("Firebase update failed:", error);
        showToast("Error connecting to database");
    });
}

// ═══════════════════════════════════════════════
//  State
// ═══════════════════════════════════════════════
let currentData = [];
let slideBlocks = [];
let currentPageIndex = -1;
let currentSlideIndex = -1;
let currentFontSize = 5.0; // vw
let stagedContent = null;  // content staged in preview but not yet live
let editingPageId = null;
let deletedPages = [];

// ═══════════════════════════════════════════════
//  DOM References
// ═══════════════════════════════════════════════
const pageListEl            = document.getElementById('pageList');
const slideListEl           = document.getElementById('slideList');
const searchInput           = document.getElementById('searchInput');
const currentPageTitle      = document.getElementById('currentPageTitle');
const livePreviewContent    = document.getElementById('livePreviewContent');
const stagedPreviewContent  = document.getElementById('stagedPreviewContent');
const openProjectorBtn      = document.getElementById('openProjectorBtn');
const clearProjectorBtn2    = document.getElementById('clearProjectorBtn2');
const goLiveBtn             = document.getElementById('goLiveBtn');
const toastEl               = document.getElementById('toast');
const decreaseFontBtn       = document.getElementById('decreaseFontBtn');
const increaseFontBtn       = document.getElementById('increaseFontBtn');
const currentFontSizeDisplay= document.getElementById('currentFontSizeDisplay');
const addManualTextBtn      = document.getElementById('addManualTextBtn');
const prevSlideBtn          = document.getElementById('prevSlideBtn');
const nextSlideBtn          = document.getElementById('nextSlideBtn');
const saveSettingsBtn       = document.getElementById('saveSettingsBtn');
const searchOnlineBtn       = document.getElementById('searchOnlineBtn');
const pageActions           = document.getElementById('pageActions');
const editPageBtn           = document.getElementById('editPageBtn');
const deletePageBtn         = document.getElementById('deletePageBtn');

// ═══════════════════════════════════════════════
//  Data Loading
// ═══════════════════════════════════════════════
async function loadData() {
    try {
        const response = await fetch('worship_methods.json');
        const rawData = await response.json();

        currentData = rawData.map(item => {
            const rawSlides = item.content.split(/\n\s*\n/);
            const slides = rawSlides.filter(s => s.trim().length > 0).map(s => s.trim());

            let titleEn = item.title_en || '';
            let subtitle = '';
            if (slides.length > 0) {
                subtitle = slides[0].split('\n')[0].substring(0, 50);
            }
            
            let title = titleEn && titleEn !== "Worship Content" ? titleEn : `Page ${item.page}`;

            return {
                id: item.page,
                title: title,
                subtitle: subtitle,
                title_en: titleEn,
                slides: slides.length > 0 ? slides : [item.content.trim()]
            };
        });

        // Load saved custom pages and deleted state
        const savedCustomPages = localStorage.getItem('custom_church_pages');
        if (savedCustomPages) {
            const parsedCustom = JSON.parse(savedCustomPages);
            // We need to handle where custom pages go. 
            // For now, we'll keep the logic of prepending them, but 
            // built-in edits will stay in place if we manage them correctly.
            currentData = [...parsedCustom, ...currentData];
        }

        const savedDeleted = localStorage.getItem('church_deleted_pages');
        if (savedDeleted) {
            deletedPages = JSON.parse(savedDeleted);
        }

        currentData = currentData.filter(p => !deletedPages.includes(p.id));

        // Apply saved custom order if exists
        const savedOrder = localStorage.getItem('church_page_order');
        if (savedOrder) {
            const orderArr = JSON.parse(savedOrder);
            // Sort currentData based on the saved order of IDs
            currentData.sort((a, b) => {
                const idxA = orderArr.indexOf(a.id);
                const idxB = orderArr.indexOf(b.id);
                // If an ID isn't in the order list (newly added), put it at the end
                if (idxA === -1 && idxB === -1) return 0;
                if (idxA === -1) return 1;
                if (idxB === -1) return -1;
                return idxA - idxB;
            });
        }

        renderPageList(currentData);
    } catch (error) {
        console.error('Error loading data:', error);
        showToast('Failed to load content. Ensure worship_methods.json exists.');
    }
}

// ═══════════════════════════════════════════════
//  Drag & Drop State
// ═══════════════════════════════════════════════
let dragStartIndex = null;

function saveOrder() {
    const order = currentData.map(p => p.id);
    localStorage.setItem('church_page_order', JSON.stringify(order));
}

function handleDragStart(e) {
    dragStartIndex = +this.dataset.index;
    this.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
}

function handleDragOver(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
}

function handleDragEnter(e) {
    this.classList.add('drag-over');
}

function handleDragLeave(e) {
    this.classList.remove('drag-over');
}

function handleDrop(e) {
    e.stopPropagation();
    const dragEndIndex = +this.dataset.index;
    
    if (dragStartIndex !== null && dragStartIndex !== dragEndIndex) {
        // Save current active page ID to restore selection
        const activeId = currentPageIndex !== -1 && currentData[currentPageIndex] ? currentData[currentPageIndex].id : null;
        
        const movedItem = currentData.splice(dragStartIndex, 1)[0];
        currentData.splice(dragEndIndex, 0, movedItem);
        
        renderPageList(currentData);
        
        if (activeId !== null) {
            const newIndex = currentData.findIndex(p => p.id === activeId);
            if (newIndex !== -1) selectPage(newIndex);
        }
        
        saveOrder();
    }
    return false;
}

function handleDragEnd(e) {
    this.classList.remove('dragging');
    document.querySelectorAll('.page-item').forEach(item => item.classList.remove('drag-over'));
}

// ═══════════════════════════════════════════════
//  Render Page List
// ═══════════════════════════════════════════════
function renderPageList(data) {
    pageListEl.innerHTML = '';
    data.forEach((page, index) => {
        const li = document.createElement('li');
        li.className = 'page-item';
        li.draggable = true;
        li.dataset.index = index;
        
        li.innerHTML = `
            <div class="page-title-main">${page.title}</div>
            ${page.subtitle ? `<div class="page-title-sub">${page.subtitle}</div>` : ''}
        `;
        
        li.addEventListener('dragstart', handleDragStart);
        li.addEventListener('dragover', handleDragOver);
        li.addEventListener('drop', handleDrop);
        li.addEventListener('dragenter', handleDragEnter);
        li.addEventListener('dragleave', handleDragLeave);
        li.addEventListener('dragend', handleDragEnd);
        
        li.onclick = () => selectPage(index);
        pageListEl.appendChild(li);
    });
}

// ═══════════════════════════════════════════════
//  Page Selection
// ═══════════════════════════════════════════════
function selectPage(index) {
    if (currentPageIndex !== -1) {
        pageListEl.children[currentPageIndex]?.classList.remove('active');
    }
    currentPageIndex = index;
    pageListEl.children[currentPageIndex]?.classList.add('active');

    const page = currentData[index];
    currentPageTitle.textContent = page.title;
    if (pageActions) pageActions.classList.remove('hidden');
    renderSlideList(page.slides);
}

// ═══════════════════════════════════════════════
//  Render Slide List
// ═══════════════════════════════════════════════
function renderSlideList(slides) {
    slideListEl.innerHTML = '';
    slideBlocks = [];
    currentSlideIndex = -1;

    if (slides.length === 0) {
        slideListEl.innerHTML = `<div class="empty-state"><p>No content on this page.</p></div>`;
        return;
    }

    slides.forEach((slideContent, index) => {
        const div = document.createElement('div');
        div.className = 'slide-block';

        const numDiv = document.createElement('div');
        numDiv.className = 'slide-number';
        numDiv.textContent = index + 1;

        const txtDiv = document.createElement('div');
        txtDiv.className = 'slide-text-content';
        txtDiv.textContent = slideContent;

        div.appendChild(numDiv);
        div.appendChild(txtDiv);
        div.onclick = () => presentSlide(index, slideContent);

        slideBlocks.push(div);
        slideListEl.appendChild(div);
    });
}

// ═══════════════════════════════════════════════
//  Present Slide
// ═══════════════════════════════════════════════
function presentSlide(index, content) {
    if (currentSlideIndex !== -1 && slideBlocks[currentSlideIndex]) {
        slideBlocks[currentSlideIndex].classList.remove('active');
    }
    currentSlideIndex = index;
    if (slideBlocks[currentSlideIndex]) {
        slideBlocks[currentSlideIndex].classList.add('active');
        slideBlocks[currentSlideIndex].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    // Load into staged preview only — not yet sent to projector
    stagedContent = content;
    stagedPreviewContent.textContent = content;
    goLiveBtn.style.opacity = '1';
    goLiveBtn.style.borderColor = 'var(--accent)';
}

// ═══════════════════════════════════════════════
//  Clear Screen
// ═══════════════════════════════════════════════
function clearScreen() {
    if (currentSlideIndex !== -1 && slideBlocks[currentSlideIndex]) {
        slideBlocks[currentSlideIndex].classList.remove('active');
    }
    if (currentPageIndex !== -1 && pageListEl.children[currentPageIndex]) {
        pageListEl.children[currentPageIndex].classList.remove('active');
    }
    currentPageIndex = -1;
    currentSlideIndex = -1;
    stagedContent = null;
    currentPageTitle.textContent = 'Select a page to start';
    if (pageActions) pageActions.classList.add('hidden');
    slideListEl.innerHTML = '<div class="empty-state"><p>Select a page from the sidebar to view its content.</p></div>';
    stagedPreviewContent.innerHTML = '<em>Preview panel</em>';
    livePreviewContent.innerHTML = '<em>On Screen</em>';
    goLiveBtn.style.opacity = '';
    goLiveBtn.style.borderColor = '';
    sendCommand('clear_slide');
}

// ═══════════════════════════════════════════════
//  Font Size
// ═══════════════════════════════════════════════
function updateFontSize(delta) {
    currentFontSize = Math.min(20, Math.max(2, currentFontSize + delta));
    currentFontSizeDisplay.textContent = currentFontSize.toFixed(1) + 'vw';
    sendCommand('change_font_size', { size: currentFontSize + 'vw' });
}

decreaseFontBtn.addEventListener('click', () => updateFontSize(-0.5));
increaseFontBtn.addEventListener('click', () => updateFontSize(0.5));

// ═══════════════════════════════════════════════
//  Slide Navigation
// ═══════════════════════════════════════════════
prevSlideBtn.addEventListener('click', () => {
    if (currentPageIndex === -1) return;
    const page = currentData[currentPageIndex];
    if (currentSlideIndex > 0) {
        presentSlide(currentSlideIndex - 1, page.slides[currentSlideIndex - 1]);
        goLiveBtn.click(); // Push directly to live
    } else if (currentPageIndex > 0) {
        selectPage(currentPageIndex - 1);
        const prevPage = currentData[currentPageIndex];
        presentSlide(prevPage.slides.length - 1, prevPage.slides[prevPage.slides.length - 1]);
        goLiveBtn.click();
    }
});

nextSlideBtn.addEventListener('click', () => {
    if (currentPageIndex === -1) return;
    const page = currentData[currentPageIndex];
    if (currentSlideIndex < page.slides.length - 1) {
        presentSlide(currentSlideIndex + 1, page.slides[currentSlideIndex + 1]);
        goLiveBtn.click(); // Push directly to live
    } else if (currentPageIndex < currentData.length - 1) {
        selectPage(currentPageIndex + 1);
        presentSlide(0, currentData[currentPageIndex].slides[0]);
        goLiveBtn.click();
    }
});



// ═══════════════════════════════════════════════
//  Search Filter
// ═══════════════════════════════════════════════
searchInput.addEventListener('input', (e) => {
    const term = e.target.value.toLowerCase();
    
    // When searching, disable drag and drop by just rendering a filtered view
    if (term) {
        const filtered = currentData.map((page, index) => ({...page, originalIndex: index})).filter(page =>
            page.title.toLowerCase().includes(term) ||
            (page.subtitle && page.subtitle.toLowerCase().includes(term)) ||
            (page.title_en && page.title_en.toLowerCase().includes(term)) ||
            page.slides.some(s => s.toLowerCase().includes(term))
        );
        
        pageListEl.innerHTML = '';
        filtered.forEach((page) => {
            const li = document.createElement('li');
            li.className = 'page-item';
            // Disable drag while searching to avoid index mess
            li.innerHTML = `
                <div class="page-title-main">${page.title}</div>
                ${page.subtitle ? `<div class="page-title-sub">${page.subtitle}</div>` : ''}
            `;
            li.onclick = () => selectPage(page.originalIndex);
            pageListEl.appendChild(li);
        });
    } else {
        renderPageList(currentData);
    }
});

// ═══════════════════════════════════════════════
//  Open Projector
// ═══════════════════════════════════════════════
openProjectorBtn.addEventListener('click', () => {
    window.open('projector.html', 'ChurchProjector', 'width=1280,height=720,menubar=no,toolbar=no,location=no,status=no');
    showToast('Projector window opened!');
});

// ═══════════════════════════════════════════════
//  Go Live Button
// ═══════════════════════════════════════════════
goLiveBtn.addEventListener('click', () => {
    if (!stagedContent) { showToast('Nothing staged — click a slide first'); return; }
    livePreviewContent.textContent = stagedContent;
    sendCommand('show_slide', { content: stagedContent });
    goLiveBtn.style.opacity = '';
    goLiveBtn.style.borderColor = '';
    showToast('Slide is now live!');
});

// ═══════════════════════════════════════════════
//  Clear Screen Button
// ═══════════════════════════════════════════════
clearProjectorBtn2.addEventListener('click', clearScreen);

// ═══════════════════════════════════════════════
//  Toast
// ═══════════════════════════════════════════════
function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.remove('hidden');
    setTimeout(() => toastEl.classList.add('hidden'), 3000);
}

// ═══════════════════════════════════════════════
//  Add Custom Text Modal
// ═══════════════════════════════════════════════
const addTextModal      = document.getElementById('addTextModal');
const closeModalBtn     = document.getElementById('closeModalBtn');
const cancelModalBtn    = document.getElementById('cancelModalBtn');
const saveCustomTextBtn = document.getElementById('saveCustomTextBtn');
const customTitleInput  = document.getElementById('customTitle');
const customContentInput= document.getElementById('customContent');

function openModal() {
    editingPageId = null;
    customTitleInput.value = '';
    customContentInput.value = '';
    document.getElementById('addTextModal').querySelector('h3').textContent = 'Add Custom Text';
    addTextModal.classList.remove('hidden');
}

function closeModal() {
    addTextModal.classList.add('hidden');
}

function saveCustomText() {
    const title   = customTitleInput.value.trim() || 'Untitled';
    const content = customContentInput.value.trim();
    if (!content) { showToast('Content cannot be empty'); return; }

    const slides = content.split(/\n\s*\n/).filter(s => s.trim()).map(s => s.trim());

    if (editingPageId) {
        if (typeof editingPageId === 'string') {
            const pageObj = currentData.find(p => p.id === editingPageId);
            if (pageObj) {
                pageObj.title = title;
                pageObj.slides = slides;
            }
            let customArr = JSON.parse(localStorage.getItem('custom_church_pages') || '[]');
            const idx = customArr.findIndex(p => p.id === editingPageId);
            if (idx !== -1) {
                customArr[idx].title = title;
                customArr[idx].slides = slides;
                localStorage.setItem('custom_church_pages', JSON.stringify(customArr));
            }
            showToast('Page updated successfully!');
        } else {
            const idx = currentData.findIndex(p => p.id === editingPageId);
            if (idx !== -1) {
                deletedPages.push(editingPageId);
                localStorage.setItem('church_deleted_pages', JSON.stringify(deletedPages));
                
                const newPage = { id: 'custom_' + Date.now(), title, slides };
                
                // Replace in-place so it stays in the same position
                currentData[idx] = newPage;
                
                let customArr = JSON.parse(localStorage.getItem('custom_church_pages') || '[]');
                customArr.push(newPage);
                localStorage.setItem('custom_church_pages', JSON.stringify(customArr));
                showToast('Page updated in position!');
            }
        }
        clearScreen();
    } else {
        const newPage = { id: 'custom_' + Date.now(), title, slides };
        currentData.unshift(newPage);
        const savedCustomPages = localStorage.getItem('custom_church_pages');
        let customArr = savedCustomPages ? JSON.parse(savedCustomPages) : [];
        customArr.unshift(newPage);
        localStorage.setItem('custom_church_pages', JSON.stringify(customArr));
        showToast('Custom text saved successfully!');
    }

    renderPageList(currentData);
    saveOrder();
    closeModal();
}

addManualTextBtn.addEventListener('click', openModal);
closeModalBtn.addEventListener('click', closeModal);
cancelModalBtn.addEventListener('click', closeModal);
saveCustomTextBtn.addEventListener('click', saveCustomText);

editPageBtn.addEventListener('click', () => {
    if (currentPageIndex === -1) return;
    const page = currentData[currentPageIndex];
    editingPageId = page.id;
    customTitleInput.value = page.title.replace(/^Page \d+ - /, '').replace(/Page \d+ - .* \| /, '');
    customContentInput.value = page.slides.join('\n\n');
    document.getElementById('addTextModal').querySelector('h3').textContent = 'Edit Page';
    addTextModal.classList.remove('hidden');
});

deletePageBtn.addEventListener('click', () => {
    if (currentPageIndex === -1) return;
    if (!confirm('Are you sure you want to delete this page?')) return;
    
    const page = currentData[currentPageIndex];
    if (typeof page.id === 'number') {
        deletedPages.push(page.id);
        localStorage.setItem('church_deleted_pages', JSON.stringify(deletedPages));
    } else {
        let customArr = JSON.parse(localStorage.getItem('custom_church_pages') || '[]');
        customArr = customArr.filter(p => p.id !== page.id);
        localStorage.setItem('custom_church_pages', JSON.stringify(customArr));
    }
    
    currentData.splice(currentPageIndex, 1);
    clearScreen();
    renderPageList(currentData);
    showToast('Page deleted');
});

// Close modal on backdrop click
addTextModal.addEventListener('click', (e) => { if (e.target === addTextModal) closeModal(); });

// ═══════════════════════════════════════════════
//  Nav Tabs & Popups
// ═══════════════════════════════════════════════
const navTabs = document.querySelectorAll('.nav-tab');
const navPopups = document.querySelectorAll('.nav-popup');

navTabs.forEach(tab => {
    tab.addEventListener('click', (e) => {
        e.stopPropagation();
        const targetId = tab.getAttribute('data-popup');
        const popup = document.getElementById(targetId);
        
        // Hide others
        navPopups.forEach(p => {
            if (p.id !== targetId) p.classList.add('hidden');
        });
        navTabs.forEach(t => t.classList.remove('active'));

        // Toggle current
        if (popup) {
            popup.classList.toggle('hidden');
            if (!popup.classList.contains('hidden')) {
                tab.classList.add('active');
            }
        }
    });
});

document.addEventListener('click', (e) => {
    if (!e.target.closest('.nav-tab-wrap')) {
        navPopups.forEach(p => p.classList.add('hidden'));
        navTabs.forEach(t => t.classList.remove('active'));
    }
});

// Popup item selection
document.querySelectorAll('.nav-popup-item').forEach(item => {
    item.addEventListener('click', (e) => {
        e.stopPropagation();
        
        const parentPopup = item.closest('.nav-popup');
        parentPopup.querySelectorAll('.nav-popup-item').forEach(btn => btn.classList.remove('active'));
        item.classList.add('active');

        const settingId = item.getAttribute('data-setting');
        const value = item.getAttribute('data-value');
        if (settingId) {
            const selectEl = document.getElementById(settingId);
            if (selectEl) selectEl.value = value;
            saveSettings(false); // auto-save
        }
        
        navPopups.forEach(p => p.classList.add('hidden'));
        navTabs.forEach(t => t.classList.remove('active'));
    });
});

// Auto-save form inputs on Enter
document.querySelectorAll('.nav-popup-field input[type="text"]').forEach(input => {
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            saveSettings(false);
            navPopups.forEach(p => p.classList.add('hidden'));
            navTabs.forEach(t => t.classList.remove('active'));
        }
    });
});

// Auto-save color pickers on change
document.querySelectorAll('.nav-popup-field input[type="color"]').forEach(input => {
    input.addEventListener('input', () => {
        saveSettings(true);
    });
});

// ═══════════════════════════════════════════════
//  Settings (Inline in Right Panel)
// ═══════════════════════════════════════════════
function loadSettings() {
    const saved = localStorage.getItem('church_projector_settings');
    if (!saved) return;
    const s = JSON.parse(saved);

    const set = (id, val) => { const el = document.getElementById(id); if (el && val !== undefined) el.value = val; };
    set('motionType',       s.motionType       || 'float-up');
    set('bgGradientStart',  s.bgGradientStart  || '#1b2735');
    set('bgGradientEnd',    s.bgGradientEnd    || '#090a0f');
    set('textColor',        s.textColor        || '#ffffff');
    set('textAnimation',    s.textAnimation    || 'fade');
    set('defSub1',          s.defSub1          || 'தென்னிந்திய திருச்சபை');
    set('defSub2',          s.defSub2          || 'திருநெல்வேலி திருமண்டலம்');
    set('defMain',          s.defMain          || 'தூய யோவான் ஆலயம்');
    set('defLoc',           s.defLoc           || 'சாந்தபுரம்');

    // Sync popup active states
    document.querySelectorAll('.nav-popup-item').forEach(item => {
        const setting = item.getAttribute('data-setting');
        const val = item.getAttribute('data-value');
        if (setting && val && s[setting] === val) {
            const parent = item.closest('.nav-popup');
            if (parent) {
                parent.querySelectorAll('.nav-popup-item').forEach(btn => btn.classList.remove('active'));
                item.classList.add('active');
            }
        }
    });

    if (s.fontSize) {
        currentFontSize = parseFloat(s.fontSize);
        currentFontSizeDisplay.textContent = currentFontSize.toFixed(1) + 'vw';
    }

    sendCommand('update_settings', s);
}

function gatherSettings() {
    const get = id => document.getElementById(id)?.value || '';
    return {
        motionType:        get('motionType'),
        bgGradientStart:   get('bgGradientStart'),
        bgGradientEnd:     get('bgGradientEnd'),
        textColor:         get('textColor'),
        textAnimation:     get('textAnimation'),
        defSub1:           get('defSub1'),
        defSub2:           get('defSub2'),
        defMain:           get('defMain'),
        defLoc:            get('defLoc'),
        fontSize:          currentFontSize + 'vw',
    };
}

function saveSettings(silent = false) {
    const settings = gatherSettings();
    localStorage.setItem('church_projector_settings', JSON.stringify(settings));
    sendCommand('update_settings', settings);
    
    if (!silent) {
        showToast('Settings saved and applied!');
    }
}

saveSettingsBtn.addEventListener('click', () => saveSettings(false));

// ═══════════════════════════════════════════════
//  Online Search Modal
// ═══════════════════════════════════════════════
const searchOnlineModal   = document.getElementById('searchOnlineModal');
const closeSearchOnlineBtn= document.getElementById('closeSearchOnlineBtn');
const onlineSearchInput   = document.getElementById('onlineSearchInput');
const doOnlineSearchBtn   = document.getElementById('doOnlineSearchBtn');
const onlineSearchResults = document.getElementById('onlineSearchResults');

searchOnlineBtn.addEventListener('click', () => {
    onlineSearchInput.value = '';
    onlineSearchResults.innerHTML = '<div style="text-align:center;color:var(--text-muted);padding:20px;">Results will appear here</div>';
    searchOnlineModal.classList.remove('hidden');
});

closeSearchOnlineBtn.addEventListener('click', () => searchOnlineModal.classList.add('hidden'));
searchOnlineModal.addEventListener('click', (e) => { if (e.target === searchOnlineModal) searchOnlineModal.classList.add('hidden'); });

doOnlineSearchBtn.addEventListener('click', async () => {
    const term = onlineSearchInput.value.trim();
    if (!term) return;

    doOnlineSearchBtn.textContent = 'Searching...';
    doOnlineSearchBtn.disabled = true;
    onlineSearchResults.innerHTML = '<div style="text-align:center;color:var(--text-muted);padding:20px;">Searching tamilchristiansongs.in...</div>';

    try {
        const url = `https://tamilchristiansongs.in/?s=${encodeURIComponent(term)}`;
        const proxyUrl = `https://corsproxy.io/?${encodeURIComponent(url)}`;

        const res = await fetch(proxyUrl);
        if (!res.ok) throw new Error(`Proxy returned status ${res.status}`);

        const html = await res.text();
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, 'text/html');

        const links = [];
        const resultElements = doc.querySelectorAll('article, .post, .entry');

        if (resultElements.length > 0) {
            resultElements.forEach(el => {
                const a = el.querySelector('h2 a, .entry-title a, a[rel="bookmark"]');
                if (a && a.href && a.textContent.trim()) {
                    let cleanUrl = a.href;
                    if (cleanUrl.includes('corsproxy.io')) cleanUrl = decodeURIComponent(cleanUrl.split('?')[1]);
                    links.push({ title: a.textContent.trim(), url: cleanUrl });
                }
            });
        }

        if (links.length === 0) {
            doc.querySelectorAll('h2 a, h3 a').forEach(a => {
                if (a.href && !a.href.includes('#') && a.textContent.trim().length > 5) {
                    let cleanUrl = a.href;
                    if (cleanUrl.includes('corsproxy.io')) cleanUrl = decodeURIComponent(cleanUrl.split('?')[1]);
                    links.push({ title: a.textContent.trim(), url: cleanUrl });
                }
            });
        }

        const seen = new Set();
        const uniqueLinks = links.filter(l => {
            if (seen.has(l.url) || l.url.includes('/category/') || l.url.includes('/tag/') || l.url.includes('/author/')) return false;
            seen.add(l.url);
            return true;
        });

        if (uniqueLinks.length === 0) {
            onlineSearchResults.innerHTML = '<div style="text-align:center;color:var(--text-muted);padding:20px;">No results found. Try a different search term.</div>';
        } else {
            onlineSearchResults.innerHTML = '';
            uniqueLinks.forEach(link => {
                const div = document.createElement('div');
                div.className = 'page-item';
                div.style.cssText = 'cursor:pointer;padding:10px;border-bottom:1px solid var(--border);';
                div.textContent = link.title;
                div.onclick = () => fetchOnlineLyrics(link.url, link.title);
                onlineSearchResults.appendChild(div);
            });
        }
    } catch (e) {
        console.error('Search error:', e);
        onlineSearchResults.innerHTML = `<div style="text-align:center;color:var(--danger);padding:20px;">Error: ${e.message}. Please try again later.</div>`;
    }

    doOnlineSearchBtn.textContent = 'Search';
    doOnlineSearchBtn.disabled = false;
});

async function fetchOnlineLyrics(url, title) {
    onlineSearchResults.innerHTML = '<div style="text-align:center;color:var(--text-muted);padding:20px;">Fetching lyrics...</div>';
    try {
        const proxyUrl = `https://corsproxy.io/?${encodeURIComponent(url)}`;
        const res = await fetch(proxyUrl);
        if (!res.ok) throw new Error(`Proxy returned status ${res.status}`);

        const html = await res.text();
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, 'text/html');

        const contentDiv = doc.querySelector('.entry-content, .post-content, article');
        if (!contentDiv) throw new Error("Lyrics content not found on the page.");

        contentDiv.querySelectorAll('script, style, .sharedaddy, .wpcnt, .jp-relatedposts').forEach(el => el.remove());

        let lyrics = [];
        const paragraphs = contentDiv.querySelectorAll('p, h2, h3, div');
        if (paragraphs.length > 0) {
            paragraphs.forEach(p => {
                const text = p.innerText.trim();
                if (text && text.length > 5 && !text.includes('Share this') && !text.includes('Related')) {
                    lyrics.push(text);
                }
            });
        }
        if (lyrics.length === 0) {
            const allText = contentDiv.innerText.trim();
            if (allText) lyrics.push(allText);
        }

        searchOnlineModal.classList.add('hidden');
        openModal();
        document.getElementById('customTitle').value = title;
        document.getElementById('customContent').value = lyrics.join('\n\n');

    } catch (e) {
        console.error('Fetch error:', e);
        onlineSearchResults.innerHTML = `<div style="text-align:center;color:var(--danger);padding:20px;">Error fetching lyrics: ${e.message}</div>`;
    }
}

// ═══════════════════════════════════════════════
//  Keyboard Shortcuts
// ═══════════════════════════════════════════════
document.addEventListener('keydown', (e) => {
    // Arrow keys for slide navigation (only when not typing)
    if (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA') return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        nextSlideBtn.click();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        prevSlideBtn.click();
    } else if (e.key === 'Escape') {
        closeModal();
        searchOnlineModal.classList.add('hidden');
    }
});

// ═══════════════════════════════════════════════
//  Init
// ═══════════════════════════════════════════════
window.addEventListener('DOMContentLoaded', () => {
    loadData();
    loadSettings();
});
