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

// BroadcastChannels for direct zero-latency sync with same-browser projector window
const localMediaChannel = (typeof BroadcastChannel !== 'undefined')
    ? new BroadcastChannel('cue_local_media')
    : null;
const liveSyncChannel = (typeof BroadcastChannel !== 'undefined')
    ? new BroadcastChannel('cue_live_sync')
    : null;

function broadcastLiveSync(msg) {
    if (!liveSyncChannel) return;
    try { liveSyncChannel.postMessage(msg); } catch (_) { /* ignore */ }
}

let lastSettingsLocalSaveAt = 0;
let lastLibrarySig = '';
let saveSettingsTimer = null;
let useCustomTextColor = false;

function setSyncStatus(text, ok = true) {
    const syncLabel = document.getElementById('syncLabel');
    const syncDot = document.querySelector('#syncIndicator .sync-dot');
    if (syncLabel) syncLabel.textContent = text;
    if (syncDot) {
        syncDot.style.background = ok ? 'var(--live)' : 'var(--warning)';
        syncDot.style.boxShadow = ok ? '0 0 6px var(--live)' : '0 0 6px var(--warning)';
    }
}

let lastSentCommandTs = 0;
function sendCommand(action, payload = {}, skipLocalBroadcast = false) {
    const ts = Math.max(Date.now(), lastSentCommandTs + 1);
    lastSentCommandTs = ts;
    const packet = { action, ...payload, timestamp: ts };
    // 1. Direct instant path to same-browser projector (<1ms)
    if (!skipLocalBroadcast) broadcastLiveSync(packet);
    // 2. Backend Firebase sync for remote phones/tablets/second PCs
    db.ref('projectorCommand').set(packet).then(() => {
        setSyncStatus('Synced', true);
    }).catch(error => {
        console.error("Firebase update failed:", error);
        setSyncStatus('Offline', false);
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

let stagedContent = null;
let stagedReference = '';
let liveContent = null;
let liveReference = '';
let livePageId = null;
let liveSlideIndex = -1;

// Temporary presentation (fetched Tamil song lyrics or quick Bible passage not yet saved)
let tempPresentation = null;

// Separate STAGED vs LIVE background media so changes stay in Preview until Go Live!
let stagedLocalBgMedia = {
    type: 'none',
    objectUrl: null,
    fileName: ''
};
let liveLocalBgMedia = {
    type: 'none',
    objectUrl: null,
    fileName: ''
};

let stagedBgMedia = {
    type: 'none',         // 'none' | 'image' | 'video'
    url: '',
    dim: 45,
    blur: 0,
    loop: true,
    mute: true,
    hideDefaultText: false
};
let liveBgMedia = {
    type: 'none',
    url: '',
    dim: 45,
    blur: 0,
    loop: true,
    mute: true,
    hideDefaultText: false
};
let bgMediaInitialized = false;

function safeRevokeObjectUrl(url) {
    if (!url) return;
    if (stagedLocalBgMedia.objectUrl === url || liveLocalBgMedia.objectUrl === url) return;
    try { URL.revokeObjectURL(url); } catch (_) { /* ignore */ }
}

function getBgMediaSnapshot(stateObj, localObj) {
    if (localObj && localObj.objectUrl && localObj.type !== 'none') {
        return {
            type: localObj.type,
            src: localObj.objectUrl,
            label: localObj.fileName || 'Local file',
            isLocal: true,
            dim: stateObj.dim,
            blur: stateObj.blur,
            loop: stateObj.loop,
            mute: stateObj.mute,
            hideDefaultText: Boolean(stateObj.hideDefaultText)
        };
    }
    if (stateObj.type !== 'none' && stateObj.url) {
        return {
            type: stateObj.type,
            src: stateObj.url,
            label: stateObj.url,
            isLocal: false,
            dim: stateObj.dim,
            blur: stateObj.blur,
            loop: stateObj.loop,
            mute: stateObj.mute,
            hideDefaultText: Boolean(stateObj.hideDefaultText)
        };
    }
    return {
        type: 'none',
        src: '',
        label: '',
        isLocal: false,
        dim: stateObj.dim,
        blur: stateObj.blur,
        loop: stateObj.loop,
        mute: stateObj.mute,
        hideDefaultText: Boolean(stateObj.hideDefaultText)
    };
}

function isBgMediaDirty() {
    const s = getBgMediaSnapshot(stagedBgMedia, stagedLocalBgMedia);
    const l = getBgMediaSnapshot(liveBgMedia, liveLocalBgMedia);
    return (
        s.type !== l.type ||
        s.src !== l.src ||
        s.dim !== l.dim ||
        s.blur !== l.blur ||
        s.loop !== l.loop ||
        s.mute !== l.mute ||
        s.hideDefaultText !== l.hideDefaultText
    );
}

let editingPageId = null;
let deletedPages = [];

// Folders State
const DEFAULT_FOLDERS = [
    { id: 'morning', title: 'Morning Service', isDefault: true },
    { id: 'evening', title: 'Evening Service', isDefault: true },
    { id: 'week1', title: 'Week 1 Service', isDefault: true },
    { id: 'week3', title: 'Week 3 Service', isDefault: true }
];
let customFolders = [];
let expandedFolders = {
    morning: false,
    evening: false,
    week1: false,
    week3: false
};

function getFolders() {
    return [...DEFAULT_FOLDERS, ...customFolders];
}

// 66 Canonical Bible Books (Tamil + English) for upcoming Bible DB/API
const BIBLE_BOOKS = [
    { en: 'Genesis', ta: 'ஆதியாகமம்' },
    { en: 'Exodus', ta: 'யாத்திராகமம்' },
    { en: 'Leviticus', ta: 'லேவியராகமம்' },
    { en: 'Numbers', ta: 'எண்ணாகமம்' },
    { en: 'Deuteronomy', ta: 'உபாகமம்' },
    { en: 'Joshua', ta: 'யோசுவா' },
    { en: 'Judges', ta: 'நியாயாதிபதிகள்' },
    { en: 'Ruth', ta: 'ரூத்' },
    { en: '1 Samuel', ta: '1 சாமுவேல்' },
    { en: '2 Samuel', ta: '2 சாமுவேல்' },
    { en: '1 Kings', ta: '1 இராஜாக்கள்' },
    { en: '2 Kings', ta: '2 இராஜாக்கள்' },
    { en: '1 Chronicles', ta: '1 நாளாகமம்' },
    { en: '2 Chronicles', ta: '2 நாளாகமம்' },
    { en: 'Ezra', ta: 'எஸ்றா' },
    { en: 'Nehemiah', ta: 'நெகேமியா' },
    { en: 'Esther', ta: 'எஸ்தர்' },
    { en: 'Job', ta: 'யோபு' },
    { en: 'Psalms', ta: 'சங்கீதம்' },
    { en: 'Proverbs', ta: 'நீதிமொழிகள்' },
    { en: 'Ecclesiastes', ta: 'பிரசங்கி' },
    { en: 'Song of Solomon', ta: 'உன்னதப்பாட்டு' },
    { en: 'Isaiah', ta: 'ஏசாயா' },
    { en: 'Jeremiah', ta: 'எரேமியா' },
    { en: 'Lamentations', ta: 'புலம்பல்' },
    { en: 'Ezekiel', ta: 'எசேக்கியேல்' },
    { en: 'Daniel', ta: 'தானியேல்' },
    { en: 'Hosea', ta: 'ஓசியா' },
    { en: 'Joel', ta: 'யோவேல்' },
    { en: 'Amos', ta: 'ஆமோஸ்' },
    { en: 'Obadiah', ta: 'ஒபதியா' },
    { en: 'Jonah', ta: 'யோனா' },
    { en: 'Micah', ta: 'மீகா' },
    { en: 'Nahum', ta: 'நாகூம்' },
    { en: 'Habakkuk', ta: 'ஆபகூக்' },
    { en: 'Zephaniah', ta: 'செப்பனியா' },
    { en: 'Haggai', ta: 'ஆகாய்' },
    { en: 'Zechariah', ta: 'சகரியா' },
    { en: 'Malachi', ta: 'மல்கியா' },
    { en: 'Matthew', ta: 'மத்தேயு' },
    { en: 'Mark', ta: 'மாற்கு' },
    { en: 'Luke', ta: 'லூக்கா' },
    { en: 'John', ta: 'யோவான்' },
    { en: 'Acts', ta: 'அப்போஸ்தலர்' },
    { en: 'Romans', ta: 'ரோமர்' },
    { en: '1 Corinthians', ta: '1 கொரிந்தியர்' },
    { en: '2 Corinthians', ta: '2 கொரிந்தியர்' },
    { en: 'Galatians', ta: 'கலாத்தியர்' },
    { en: 'Ephesians', ta: 'எபேசியர்' },
    { en: 'Philippians', ta: 'பிலிப்பியர்' },
    { en: 'Colossians', ta: 'கொலோசெயர்' },
    { en: '1 Thessalonians', ta: '1 தெசலோனிக்கேயர்' },
    { en: '2 Thessalonians', ta: '2 தெசலோனிக்கேயர்' },
    { en: '1 Timothy', ta: '1 தீமோத்தேயு' },
    { en: '2 Timothy', ta: '2 தீமோத்தேயு' },
    { en: 'Titus', ta: 'தீத்து' },
    { en: 'Philemon', ta: 'பிலேமோன்' },
    { en: 'Hebrews', ta: 'எபிரெயர்' },
    { en: 'James', ta: 'யாக்கோபு' },
    { en: '1 Peter', ta: '1 பேதுரு' },
    { en: '2 Peter', ta: '2 பேதுரு' },
    { en: '1 John', ta: '1 யோவான்' },
    { en: '2 John', ta: '2 யோவான்' },
    { en: '3 John', ta: '3 யோவான்' },
    { en: 'Jude', ta: 'யூதா' },
    { en: 'Revelation', ta: 'வெளிப்படுத்தின விசேஷம்' }
];

// ═══════════════════════════════════════════════
//  DOM References
// ═══════════════════════════════════════════════
const pageListEl             = document.getElementById('pageList');
const slideListEl            = document.getElementById('slideList');
const searchInput            = document.getElementById('searchInput');
const clearSearchBtn         = document.getElementById('clearSearchBtn');
const currentPageTitle       = document.getElementById('currentPageTitle');
const sourceBadge            = document.getElementById('sourceBadge');
const slideCountBadge        = document.getElementById('slideCountBadge');
const livePreviewContent     = document.getElementById('livePreviewContent');
const stagedPreviewContent   = document.getElementById('stagedPreviewContent');
const stagedPreviewBox       = document.getElementById('stagedPreviewBox');
const livePreviewBox         = document.getElementById('livePreviewBox');
const stagedPreviewRef       = document.getElementById('stagedPreviewRef');
const livePreviewRef         = document.getElementById('livePreviewRef');
const stagedRefLabel         = document.getElementById('stagedRefLabel');
const liveRefLabel           = document.getElementById('liveRefLabel');
const liveBadge              = document.getElementById('liveBadge');
const liveBadgeText          = document.getElementById('liveBadgeText');
const openProjectorBtn       = document.getElementById('openProjectorBtn');
const clearProjectorBtn2     = document.getElementById('clearProjectorBtn2');
const goLiveBtn              = document.getElementById('goLiveBtn');
const toastEl                = document.getElementById('toast');
const decreaseFontBtn        = document.getElementById('decreaseFontBtn');
const increaseFontBtn        = document.getElementById('increaseFontBtn');
const currentFontSizeDisplay = document.getElementById('currentFontSizeDisplay');
const slideCounterDisplay    = document.getElementById('slideCounterDisplay');
const addManualTextBtn       = document.getElementById('addManualTextBtn');
const prevSlideBtn           = document.getElementById('prevSlideBtn');
const nextSlideBtn           = document.getElementById('nextSlideBtn');
const saveSettingsBtn        = document.getElementById('saveSettingsBtn');
const searchOnlineBtn        = document.getElementById('searchOnlineBtn');
const pageActions            = document.getElementById('pageActions');
const saveTempToLibraryBtn   = document.getElementById('saveTempToLibraryBtn');
const copyPageBtn            = document.getElementById('copyPageBtn');
const editPageBtn            = document.getElementById('editPageBtn');
const deletePageBtn          = document.getElementById('deletePageBtn');
const topSection             = document.getElementById('topSection');
const toggleStageSizeBtn     = document.getElementById('toggleStageSizeBtn');

// ═══════════════════════════════════════════════
//  Data Helpers
// ═══════════════════════════════════════════════
function getActivePresentation() {
    if (tempPresentation) return tempPresentation;
    if (currentPageIndex !== -1 && currentData[currentPageIndex]) return currentData[currentPageIndex];
    return null;
}

function getActivePresentationId() {
    if (tempPresentation) return '__temp__';
    if (currentPageIndex !== -1 && currentData[currentPageIndex]) return currentData[currentPageIndex].id;
    return null;
}

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// ═══════════════════════════════════════════════
//  Data Loading
// ═══════════════════════════════════════════════
let rawWorshipMethods = [];

async function loadStaticData() {
    try {
        const response = await fetch('worship_methods.json');
        rawWorshipMethods = await response.json();
        startFirebaseSync();
    } catch (error) {
        console.error('Error loading worship methods:', error);
        showToast('Failed to load static content. Ensure worship_methods.json exists.');
    }
}

function syncStateToFirebase() {
    db.ref('church_app_state').set({
        customFolders: customFolders || [],
        expandedFolders: expandedFolders || {},
        customPages: JSON.parse(localStorage.getItem('custom_church_pages') || '[]'),
        folderOverrides: JSON.parse(localStorage.getItem('church_built_in_folder_overrides') || '{}'),
        deletedPages: deletedPages || [],
        pageOrder: JSON.parse(localStorage.getItem('church_page_order') || '[]'),
        customTextPresets: customTextPresets || [],
        settings: JSON.parse(localStorage.getItem('church_projector_settings') || '{}'),
        lastUpdated: Date.now()
    }).then(() => {
        setSyncStatus('Synced', true);
    }).catch(error => {
        console.error("Firebase sync failed:", error);
        setSyncStatus('Offline', false);
    });
}

function startFirebaseSync() {
    db.ref('church_app_state').on('value', (snapshot) => {
        const state = snapshot.val();
        setSyncStatus('Synced', true);

        if (!state) {
            syncStateToFirebase();
            return;
        }

        const customPages = state.customPages || [];
        const folderOverrides = state.folderOverrides || {};
        const pageOrder = state.pageOrder || [];
        const nextFolders = state.customFolders || [];
        const nextExpanded = state.expandedFolders || {};
        const nextDeleted = state.deletedPages || [];
        const nextPresets = state.customTextPresets || [];

        const nextLibSig = JSON.stringify({
            f: nextFolders,
            e: nextExpanded,
            d: nextDeleted,
            p: customPages,
            o: folderOverrides,
            ord: pageOrder
        });

        customFolders = nextFolders;
        localStorage.setItem('church_custom_folders', JSON.stringify(customFolders));

        expandedFolders = nextExpanded;
        localStorage.setItem('church_expanded_folders', JSON.stringify(expandedFolders));

        deletedPages = nextDeleted;
        localStorage.setItem('church_deleted_pages', JSON.stringify(deletedPages));

        localStorage.setItem('custom_church_pages', JSON.stringify(customPages));
        localStorage.setItem('church_built_in_folder_overrides', JSON.stringify(folderOverrides));
        localStorage.setItem('church_page_order', JSON.stringify(pageOrder));

        const nextPresetsSig = JSON.stringify(nextPresets);
        if (JSON.stringify(customTextPresets) !== nextPresetsSig) {
            customTextPresets = nextPresets;
            localStorage.setItem('cue_custom_text_presets', JSON.stringify(customTextPresets));
            renderDefaultTextPresets();
        }

        // Ignore stale Firebase echo right after a local settings edit (stops color picker snap-back)
        const remoteFresh = !state.settings || !state.lastUpdated || (Date.now() - lastSettingsLocalSaveAt > 900);
        if (state.settings && remoteFresh) {
            localStorage.setItem('church_projector_settings', JSON.stringify(state.settings));
            applySettingsToNavbar(state.settings);
        }

        // Optimization: skip expensive sidebar DOM rebuild when only settings/colors changed!
        if (nextLibSig !== lastLibrarySig) {
            lastLibrarySig = nextLibSig;
            rebuildData();
        }
    });
}

function rebuildData() {
    if (rawWorshipMethods.length === 0) return;

    let processedData = rawWorshipMethods.map(item => {
        const rawSlides = item.content.split(/\n\s*\n/);
        const slides = rawSlides.filter(s => s.trim().length > 0).map(s => s.trim());

        let titleEn = item.title_en || '';
        let subtitle = '';
        if (slides.length > 0) {
            subtitle = slides[0].split('\n')[0].substring(0, 50);
        }

        let title = titleEn && titleEn !== "Worship Content" ? titleEn : `Page ${item.page}`;

        let folderId = null;
        const pNum = item.page;
        if (pNum >= 1 && pNum <= 20) folderId = 'morning';
        else if (pNum >= 21 && pNum <= 28) folderId = 'evening';
        else if (pNum >= 29 && pNum <= 74) folderId = 'week1';
        else if (pNum >= 75 && pNum <= 87) folderId = 'week3';

        return {
            id: item.page,
            title: title,
            subtitle: subtitle,
            title_en: titleEn,
            folderId: folderId,
            slides: slides.length > 0 ? slides : [item.content.trim()]
        };
    });

    const savedCustomPages = localStorage.getItem('custom_church_pages');
    if (savedCustomPages) {
        const parsedCustom = JSON.parse(savedCustomPages);
        currentData = [...parsedCustom, ...processedData];
    } else {
        currentData = processedData;
    }

    const savedOverrides = localStorage.getItem('church_built_in_folder_overrides');
    if (savedOverrides) {
        const overrides = JSON.parse(savedOverrides);
        currentData.forEach(page => {
            if (overrides[page.id] !== undefined) {
                page.folderId = overrides[page.id];
            }
        });
    }

    const savedDeleted = localStorage.getItem('church_deleted_pages');
    if (savedDeleted) {
        deletedPages = JSON.parse(savedDeleted);
    }
    currentData = currentData.filter(p => !deletedPages.includes(p.id));

    const savedOrder = localStorage.getItem('church_page_order');
    if (savedOrder) {
        const orderArr = JSON.parse(savedOrder);
        currentData.sort((a, b) => {
            const idxA = orderArr.indexOf(a.id);
            const idxB = orderArr.indexOf(b.id);
            if (idxA === -1 && idxB === -1) return 0;
            if (idxA === -1) return 1;
            if (idxB === -1) return -1;
            return idxA - idxB;
        });
    }

    const activeId = (!tempPresentation && currentPageIndex !== -1 && currentData[currentPageIndex])
        ? currentData[currentPageIndex].id
        : null;

    renderPageList(currentData);

    if (activeId !== null) {
        const newIndex = currentData.findIndex(p => p.id === activeId);
        if (newIndex !== -1) {
            currentPageIndex = newIndex;
            document.querySelectorAll('.page-item').forEach(item => {
                item.classList.toggle('active', item.dataset.index !== undefined && +item.dataset.index === newIndex);
            });
        } else {
            resetControlPanel();
        }
    }
}

// ═══════════════════════════════════════════════
//  Drag & Drop State
// ═══════════════════════════════════════════════
let dragStartIndex = null;

function saveOrder() {
    const order = currentData.map(p => p.id);
    localStorage.setItem('church_page_order', JSON.stringify(order));
    syncStateToFirebase();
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

function handleDragEnter() {
    this.classList.add('drag-over');
}

function handleDragLeave() {
    this.classList.remove('drag-over');
}

function savePageFolder(pageId, folderId) {
    const pageObj = currentData.find(p => p.id === pageId);
    if (!pageObj) return;

    pageObj.folderId = folderId;

    if (typeof pageId === 'string' && pageId.startsWith('custom_')) {
        let customArr = JSON.parse(localStorage.getItem('custom_church_pages') || '[]');
        const idx = customArr.findIndex(p => p.id === pageId);
        if (idx !== -1) {
            customArr[idx].folderId = folderId;
            localStorage.setItem('custom_church_pages', JSON.stringify(customArr));
        }
    } else {
        let overrides = JSON.parse(localStorage.getItem('church_built_in_folder_overrides') || '{}');
        overrides[pageId] = folderId;
        localStorage.setItem('church_built_in_folder_overrides', JSON.stringify(overrides));
    }
    syncStateToFirebase();
}

function handleDrop(e) {
    e.stopPropagation();
    const dragEndIndex = +this.dataset.index;

    if (dragStartIndex !== null && dragStartIndex !== dragEndIndex) {
        const activeId = (!tempPresentation && currentPageIndex !== -1 && currentData[currentPageIndex])
            ? currentData[currentPageIndex].id
            : null;

        const draggedPage = currentData[dragStartIndex];
        const targetPage = currentData[dragEndIndex];

        if (draggedPage && targetPage && draggedPage.folderId !== targetPage.folderId) {
            savePageFolder(draggedPage.id, targetPage.folderId);
            if (targetPage.folderId) {
                expandedFolders[targetPage.folderId] = true;
                localStorage.setItem('church_expanded_folders', JSON.stringify(expandedFolders));
            }
        }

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

function handleDragEnd() {
    this.classList.remove('dragging');
    document.querySelectorAll('.page-item').forEach(item => item.classList.remove('drag-over'));
}

// Attach outer drop listener ONCE (fixes duplicate listener bug from re-renders)
if (pageListEl) {
    pageListEl.addEventListener('dragover', (e) => {
        e.preventDefault();
    });
    pageListEl.addEventListener('drop', (e) => {
        if (e.target === pageListEl) {
            e.preventDefault();
            if (dragStartIndex !== null && currentData[dragStartIndex]) {
                const draggedPage = currentData[dragStartIndex];
                if (draggedPage.folderId !== null) {
                    savePageFolder(draggedPage.id, null);
                    showToast(`Moved "${draggedPage.title}" outside of folders`);
                    renderPageList(currentData);
                }
            }
        }
    });
}

// ═══════════════════════════════════════════════
//  Render Page List & Folders
// ═══════════════════════════════════════════════
function renderPageList(data) {
    pageListEl.innerHTML = '';
    const term = searchInput.value.trim().toLowerCase();

    if (clearSearchBtn) {
        clearSearchBtn.classList.toggle('hidden', term.length === 0);
    }

    if (term) {
        let matchCount = 0;
        data.forEach((page, index) => {
            const matches = page.title.toLowerCase().includes(term) ||
                (page.subtitle && page.subtitle.toLowerCase().includes(term)) ||
                (page.title_en && page.title_en.toLowerCase().includes(term)) ||
                page.slides.some(s => s.toLowerCase().includes(term));

            if (matches) {
                matchCount++;
                const li = document.createElement('li');
                li.className = 'page-item';
                li.dataset.index = index;
                if (!tempPresentation && currentPageIndex === index) {
                    li.classList.add('active');
                }
                li.innerHTML = `
                    <div class="page-title-main">${escapeHtml(page.title)}</div>
                    ${page.subtitle ? `<div class="page-title-sub">${escapeHtml(page.subtitle)}</div>` : ''}
                `;
                li.onclick = () => selectPage(index);
                pageListEl.appendChild(li);
            }
        });

        if (matchCount === 0) {
            const emptyLi = document.createElement('li');
            emptyLi.className = 'sidebar-empty-note';
            emptyLi.textContent = `No pages or slides matched "${searchInput.value.trim()}".`;
            pageListEl.appendChild(emptyLi);
        }
        return;
    }

    const folders = getFolders();
    const hasClipboard = Boolean(libraryClipboard);

    folders.forEach(folder => {
        const folderLi = document.createElement('li');
        folderLi.className = 'folder-item';

        const isExpanded = !!expandedFolders[folder.id];
        const folderPages = data.reduce((acc, p, idx) => {
            if (p.folderId === folder.id) acc.push({ page: p, index: idx });
            return acc;
        }, []);

        const copyBtnHtml = `
            <button class="icon-btn folder-action-btn" onclick="copyFolder('${escapeHtml(folder.id)}')" title="Copy folder &amp; all files inside">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
            </button>
        `;
        const pasteBtnHtml = hasClipboard ? `
            <button class="icon-btn folder-action-btn folder-paste-btn" onclick="pasteClipboardIntoFolder('${escapeHtml(folder.id)}')" title="Paste copied item into this folder">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path><rect x="8" y="2" width="8" height="4" rx="1" ry="1"></rect></svg>
            </button>
        ` : '';
        const manageBtnsHtml = !folder.isDefault ? `
            <button class="icon-btn folder-action-btn" onclick="openFolderEditModal('${escapeHtml(folder.id)}')" title="Rename Folder">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
            </button>
            <button class="icon-btn folder-action-btn" onclick="deleteFolder('${escapeHtml(folder.id)}')" title="Delete Folder" style="color: var(--danger);">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            </button>
        ` : '';

        folderLi.innerHTML = `
            <div class="folder-header" data-folder-id="${escapeHtml(folder.id)}">
                <span class="folder-toggle-icon">${isExpanded ? '▼' : '▶'}</span>
                <svg class="folder-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
                </svg>
                <span class="folder-title">${escapeHtml(folder.title)}</span>
                <span class="folder-count">${folderPages.length}</span>
                <div class="folder-actions" onclick="event.stopPropagation();">
                    ${pasteBtnHtml}${copyBtnHtml}${manageBtnsHtml}
                </div>
            </div>
        `;

        const headerEl = folderLi.querySelector('.folder-header');
        headerEl.addEventListener('click', () => toggleFolder(folder.id));

        headerEl.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
        });
        headerEl.addEventListener('dragenter', function (e) {
            e.preventDefault();
            this.classList.add('drag-over');
        });
        headerEl.addEventListener('dragleave', function () {
            this.classList.remove('drag-over');
        });
        headerEl.addEventListener('drop', function (e) {
            e.preventDefault();
            e.stopPropagation();
            this.classList.remove('drag-over');

            if (dragStartIndex !== null && currentData[dragStartIndex]) {
                const draggedPage = currentData[dragStartIndex];
                const targetFolderId = this.dataset.folderId;

                savePageFolder(draggedPage.id, targetFolderId);

                expandedFolders[targetFolderId] = true;
                localStorage.setItem('church_expanded_folders', JSON.stringify(expandedFolders));

                showToast(`Moved "${draggedPage.title}" to "${folder.title}"`);
                renderPageList(currentData);
            }
        });

        if (isExpanded) {
            const pagesUl = document.createElement('ul');
            pagesUl.className = 'folder-pages';

            if (folderPages.length === 0) {
                const emptyLi = document.createElement('li');
                emptyLi.style.cssText = 'padding:6px 12px; color:var(--text-dim); font-size:0.74rem;';
                emptyLi.textContent = 'Empty Folder';
                pagesUl.appendChild(emptyLi);
            } else {
                folderPages.forEach(({ page, index }) => {
                    pagesUl.appendChild(createPageItem(page, index));
                });
            }

            folderLi.appendChild(pagesUl);
        }

        pageListEl.appendChild(folderLi);
    });

    const folderIds = folders.map(f => f.id);
    data.forEach((page, index) => {
        if (!page.folderId || !folderIds.includes(page.folderId)) {
            pageListEl.appendChild(createPageItem(page, index));
        }
    });
}

function createPageItem(page, index) {
    const li = document.createElement('li');
    li.className = 'page-item';
    li.draggable = true;
    li.dataset.index = index;

    if (!tempPresentation && currentPageIndex === index) {
        li.classList.add('active');
    }

    li.innerHTML = `
        <div class="page-item-text">
            <div class="page-title-main">${escapeHtml(page.title)}</div>
            ${page.subtitle ? `<div class="page-title-sub">${escapeHtml(page.subtitle)}</div>` : ''}
        </div>
        <div class="page-item-actions" onclick="event.stopPropagation();">
            <button type="button" class="page-copy-btn" title="Copy page" onclick="copyPageById(${JSON.stringify(page.id).replace(/"/g, '&quot;')})">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                </svg>
            </button>
        </div>
    `;

    li.addEventListener('dragstart', handleDragStart);
    li.addEventListener('dragover', handleDragOver);
    li.addEventListener('drop', handleDrop);
    li.addEventListener('dragenter', handleDragEnter);
    li.addEventListener('dragleave', handleDragLeave);
    li.addEventListener('dragend', handleDragEnd);

    li.onclick = () => selectPage(index);
    return li;
}

function toggleFolder(folderId) {
    expandedFolders[folderId] = !expandedFolders[folderId];
    localStorage.setItem('church_expanded_folders', JSON.stringify(expandedFolders));
    syncStateToFirebase();
    renderPageList(currentData);
}

// ═══════════════════════════════════════════════
//  Page & Temporary Presentation Selection
// ═══════════════════════════════════════════════
function showContentViewOnMobile() {
    const appContainer = document.querySelector('.app-container');
    if (appContainer) {
        appContainer.classList.remove('view-sidebar');
        appContainer.classList.add('view-content');
    }
}

function updatePresentationHeader(title, slideCount, sourceType = 'library') {
    currentPageTitle.textContent = title;

    if (slideCountBadge) {
        slideCountBadge.textContent = `${slideCount} slide${slideCount === 1 ? '' : 's'}`;
        slideCountBadge.classList.remove('hidden');
    }

    if (sourceBadge) {
        sourceBadge.className = 'source-badge';
        if (sourceType === 'lyrics') {
            sourceBadge.textContent = 'Lyrics';
            sourceBadge.classList.add('source-badge--lyrics');
        } else if (sourceType === 'bible') {
            sourceBadge.textContent = 'Bible';
            sourceBadge.classList.add('source-badge--bible');
        } else {
            sourceBadge.textContent = 'Library';
        }
    }

    if (pageActions) pageActions.classList.remove('hidden');

    const isTemp = sourceType !== 'library';
    if (saveTempToLibraryBtn) saveTempToLibraryBtn.classList.toggle('hidden', !isTemp);
    if (copyPageBtn) copyPageBtn.classList.toggle('hidden', isTemp);
    if (editPageBtn) editPageBtn.classList.toggle('hidden', isTemp);
    if (deletePageBtn) deletePageBtn.classList.toggle('hidden', isTemp);
}

function selectPage(index) {
    tempPresentation = null;
    const page = currentData[index];
    if (page && page.folderId) {
        expandedFolders[page.folderId] = true;
        localStorage.setItem('church_expanded_folders', JSON.stringify(expandedFolders));
        syncStateToFirebase();
    }

    currentPageIndex = index;
    renderPageList(currentData);

    if (page) {
        updatePresentationHeader(page.title, page.slides.length, 'library');
        renderSlideList(page.slides);
    }

    showContentViewOnMobile();
}

function loadTempPresentation(title, slides, source = 'lyrics', reference = '', slideRefs = null) {
    tempPresentation = {
        id: '__temp__',
        title,
        slides,
        source,
        reference,
        slideRefs: Array.isArray(slideRefs) ? slideRefs : null
    };
    document.querySelectorAll('.page-item.active').forEach(el => el.classList.remove('active'));
    updatePresentationHeader(title, slides.length, source);
    renderSlideList(slides, reference, slideRefs);
    showContentViewOnMobile();
}

// ═══════════════════════════════════════════════
//  Render Slide List & Indicators
// ═══════════════════════════════════════════════
function updateSlideCounter() {
    if (!slideCounterDisplay) return;
    const active = getActivePresentation();
    if (!active || !active.slides.length || currentSlideIndex === -1) {
        slideCounterDisplay.textContent = active && active.slides.length ? `— / ${active.slides.length}` : '—';
        return;
    }
    slideCounterDisplay.textContent = `${currentSlideIndex + 1} / ${active.slides.length}`;
}

function refreshSlideCardStates() {
    const activeId = getActivePresentationId();
    slideBlocks.forEach((div, idx) => {
        const isStaged = idx === currentSlideIndex;
        const isLive = liveContent !== null && livePageId === activeId && liveSlideIndex === idx;

        div.classList.toggle('active', isStaged);
        div.classList.toggle('is-live', isLive);

        const tagsEl = div.querySelector('.slide-state-tags');
        if (tagsEl) {
            let tagsHtml = '';
            if (isLive) tagsHtml += '<span class="slide-tag slide-tag--live">LIVE</span>';
            if (isStaged && !isLive) tagsHtml += '<span class="slide-tag slide-tag--preview">PREVIEW</span>';
            tagsEl.innerHTML = tagsHtml;
        }
    });
    updateSlideCounter();
}

function updatePreviewBoxesUI() {
    const hasStaged = Boolean(stagedContent);
    const bgDirty = isBgMediaDirty();
    const stagedSnap = getBgMediaSnapshot(stagedBgMedia, stagedLocalBgMedia);
    const liveSnap = getBgMediaSnapshot(liveBgMedia, liveLocalBgMedia);

    if (stagedPreviewBox) {
        stagedPreviewBox.classList.toggle('has-staged', hasStaged);
        stagedPreviewBox.classList.toggle('bg-dirty', bgDirty);
    }

    if (hasStaged) {
        stagedPreviewContent.textContent = stagedContent;
    } else if (bgDirty) {
        const bgMsg = stagedSnap.type === 'none'
            ? (stagedSnap.hideDefaultText ? 'Staged: Blank (no default text)' : 'Staged: Gradient background')
            : (stagedSnap.hideDefaultText ? `Staged ${stagedSnap.type} · Media Only` : `Staged ${stagedSnap.type} background`);
        stagedPreviewContent.innerHTML = `<em>${escapeHtml(bgMsg)}<br>Click Go Live to display</em>`;
    } else if (stagedSnap.hideDefaultText) {
        stagedPreviewContent.innerHTML = '<em>Media Only (default text hidden)</em>';
    } else {
        stagedPreviewContent.innerHTML = '<em>Click a slide below to preview</em>';
    }
    if (stagedPreviewRef) {
        stagedPreviewRef.textContent = stagedReference;
        stagedPreviewRef.classList.toggle('hidden', !stagedReference);
    }
    if (stagedRefLabel) {
        stagedRefLabel.textContent = stagedReference || (bgDirty ? 'Bg Staged' : '');
    }

    const isLive = Boolean(liveContent);
    if (livePreviewBox) {
        livePreviewBox.classList.toggle('is-live', isLive);
        livePreviewBox.classList.toggle('theme-christmas', !isLive && !liveSnap.hideDefaultText && eventState.eventTheme === 'christmas');
        livePreviewBox.classList.toggle('theme-newyear', !isLive && !liveSnap.hideDefaultText && eventState.eventTheme === 'newyear');
    }
    if (liveBadge && liveBadgeText) {
        liveBadge.classList.toggle('preview-badge--live', isLive);
        liveBadge.classList.toggle('preview-badge--idle', !isLive);
        liveBadgeText.textContent = isLive ? 'Live on Screen' : 'On Screen';
    }

    if (isLive) {
        livePreviewContent.textContent = liveContent;
    } else if (eventState.countdownEnabled && eventState.countdownMode === 'fullscreen') {
        livePreviewContent.textContent = `${eventState.countdownTitle}\n${getCountdownShortDisplay()}`;
    } else if (liveSnap.hideDefaultText) {
        livePreviewContent.innerHTML = liveSnap.type !== 'none'
            ? `<em>Media Only · Default Text Hidden</em>`
            : `<em>Default Text Hidden</em>`;
    } else {
        const defMain = document.getElementById('defMain')?.value || 'Default Screen';
        const presetLabel = getAllTextPresets().find(p => p.id === eventState.activeTextPresetId)?.name || 'Default';
        livePreviewContent.innerHTML = `<em>${escapeHtml(presetLabel)} · Default Screen</em>\n${escapeHtml(defMain)}`;
    }
    if (livePreviewRef) {
        livePreviewRef.textContent = isLive ? liveReference : '';
        livePreviewRef.classList.toggle('hidden', !(isLive && liveReference));
    }
    if (liveRefLabel) {
        liveRefLabel.textContent = isLive ? (liveReference || '') : (liveSnap.hideDefaultText ? 'Media Only' : '');
    }

    const stagedDiffers = hasStaged && (stagedContent !== liveContent || stagedReference !== liveReference);
    if (goLiveBtn) {
        goLiveBtn.classList.toggle('ready', stagedDiffers || bgDirty);
    }
}

function renderSlideList(slides, defaultRef = '', slideRefs = null) {
    slideListEl.innerHTML = '';
    slideBlocks = [];
    currentSlideIndex = -1;

    if (slides.length === 0) {
        slideListEl.innerHTML = `<div class="empty-state"><p>No content on this page.</p></div>`;
        updateSlideCounter();
        return;
    }

    slides.forEach((slideContent, index) => {
        const slideRef = (Array.isArray(slideRefs) && slideRefs[index]) ? slideRefs[index] : defaultRef;
        const div = document.createElement('div');
        div.className = 'slide-block';

        const numDiv = document.createElement('div');
        numDiv.className = 'slide-number';
        numDiv.textContent = index + 1;

        const bodyWrap = document.createElement('div');
        bodyWrap.className = 'slide-body-wrap';

        if (slideRef) {
            const refDiv = document.createElement('div');
            refDiv.className = 'bible-verse-ref';
            refDiv.textContent = slideRef;
            bodyWrap.appendChild(refDiv);
        }

        const txtDiv = document.createElement('div');
        txtDiv.className = 'slide-text-content';
        txtDiv.textContent = slideContent;

        const tagsDiv = document.createElement('div');
        tagsDiv.className = 'slide-state-tags';

        bodyWrap.appendChild(txtDiv);
        bodyWrap.appendChild(tagsDiv);

        const editSlideBtn = document.createElement('button');
        editSlideBtn.type = 'button';
        editSlideBtn.className = 'slide-edit-btn';
        editSlideBtn.title = `Edit Slide ${index + 1}`;
        editSlideBtn.setAttribute('aria-label', `Edit Slide ${index + 1}`);
        editSlideBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>`;
        editSlideBtn.onclick = (e) => {
            e.stopPropagation();
            openEditSlideModal(index);
        };
        editSlideBtn.ondblclick = (e) => e.stopPropagation();

        div.appendChild(numDiv);
        div.appendChild(bodyWrap);
        div.appendChild(editSlideBtn);

        div.onclick = () => presentSlide(index, slideContent, slideRef);
        div.ondblclick = () => {
            presentSlide(index, slideContent, slideRef);
            goLive();
        };

        slideBlocks.push(div);
        slideListEl.appendChild(div);
    });

    refreshSlideCardStates();
}

// ═══════════════════════════════════════════════
//  Present Slide & Go Live
// ═══════════════════════════════════════════════
function presentSlide(index, content, reference = '') {
    currentSlideIndex = index;
    stagedContent = content;
    stagedReference = reference || '';

    refreshSlideCardStates();
    if (slideBlocks[currentSlideIndex]) {
        slideBlocks[currentSlideIndex].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    updatePreviewBoxesUI();
}

function goLive() {
    const bgDirty = isBgMediaDirty();
    const slideChanged = Boolean(stagedContent) && (stagedContent !== liveContent || stagedReference !== liveReference);

    if (!stagedContent && !bgDirty) {
        showToast('Nothing staged — click a slide or change background media first');
        return;
    }

    // 1. If background image/video or hideDefaultText is staged, fade it onto live projector now!
    if (bgDirty) {
        const prevLiveUrl = liveLocalBgMedia.objectUrl;
        liveBgMedia = { ...stagedBgMedia };
        liveLocalBgMedia = { ...stagedLocalBgMedia };
        if (prevLiveUrl && prevLiveUrl !== liveLocalBgMedia.objectUrl) {
            safeRevokeObjectUrl(prevLiveUrl);
        }
        broadcastLocalMedia();
        saveSettings(true);
        applyAppearanceToPreviews();
    }

    // 2. Push staged slide content live if present
    if (stagedContent) {
        liveContent = stagedContent;
        liveReference = stagedReference;
        livePageId = getActivePresentationId();
        liveSlideIndex = currentSlideIndex;

        sendCommand('show_slide', {
            content: stagedContent,
            reference: stagedReference || ''
        });
    }

    refreshSlideCardStates();
    updatePreviewBoxesUI();

    if (bgDirty && slideChanged) showToast('Background & slide are now live!');
    else if (bgDirty) showToast('Background faded in on live screen!');
    else showToast('Slide is now live!');
}

// ═══════════════════════════════════════════════
//  Clear Screen & Control Panel Reset
// ═══════════════════════════════════════════════
function clearScreen() {
    liveContent = null;
    liveReference = '';
    livePageId = null;
    liveSlideIndex = -1;
    sendCommand('clear_slide');
    refreshSlideCardStates();
    updatePreviewBoxesUI();
}

function resetControlPanel() {
    tempPresentation = null;
    document.querySelectorAll('.page-item.active').forEach(el => el.classList.remove('active'));
    currentPageIndex = -1;
    currentSlideIndex = -1;
    stagedContent = null;
    stagedReference = '';
    liveContent = null;
    liveReference = '';
    livePageId = null;
    liveSlideIndex = -1;
    slideBlocks = [];

    currentPageTitle.textContent = 'Select a page to start';
    if (pageActions) pageActions.classList.add('hidden');
    if (sourceBadge) sourceBadge.classList.add('hidden');
    if (slideCountBadge) slideCountBadge.classList.add('hidden');
    slideListEl.innerHTML = `<div class="empty-state">
        <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2">
            <rect x="3" y="3" width="18" height="18" rx="2"></rect>
            <circle cx="8.5" cy="8.5" r="1.5"></circle>
            <polyline points="21 15 16 10 5 21"></polyline>
        </svg>
        <p>Select a page from <strong>Library</strong>, look up a verse in <strong>Bible</strong>, or search a song in <strong>Lyrics</strong>.</p>
    </div>`;

    updatePreviewBoxesUI();
    updateSlideCounter();
    sendCommand('clear_slide');

    const appContainer = document.querySelector('.app-container');
    if (appContainer) {
        appContainer.classList.remove('view-content');
        appContainer.classList.add('view-sidebar');
    }
}

// ═══════════════════════════════════════════════
//  Font Size & Text Alignment
// ═══════════════════════════════════════════════
function updateFontSize(delta) {
    currentFontSize = Math.min(20, Math.max(2, +(currentFontSize + delta).toFixed(1)));
    currentFontSizeDisplay.textContent = currentFontSize.toFixed(1) + 'vw';
    sendCommand('change_font_size', { size: currentFontSize + 'vw' });
    saveSettings(true);
}

decreaseFontBtn.addEventListener('click', () => updateFontSize(-0.5));
increaseFontBtn.addEventListener('click', () => updateFontSize(0.5));

function applyTextAlignmentToUI(align) {
    const valid = ['left', 'center', 'justify'].includes(align) ? align : 'justify';
    const alignSelect = document.getElementById('textAlign');
    if (alignSelect) alignSelect.value = valid;

    document.querySelectorAll('.align-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.align === valid);
    });

    if (stagedPreviewContent) stagedPreviewContent.style.textAlign = valid;
    if (livePreviewContent) livePreviewContent.style.textAlign = valid;
}

document.querySelectorAll('.align-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const align = btn.dataset.align;
        applyTextAlignmentToUI(align);
        saveSettings(true);
        showToast(`Text alignment: ${align}`);
    });
});

// Stage Expand / Compact toggle
if (toggleStageSizeBtn && topSection) {
    const savedExpanded = localStorage.getItem('cue_stage_expanded') === 'true';
    topSection.classList.toggle('stage-expanded', savedExpanded);
    toggleStageSizeBtn.classList.toggle('active', savedExpanded);

    toggleStageSizeBtn.addEventListener('click', () => {
        const expanded = topSection.classList.toggle('stage-expanded');
        toggleStageSizeBtn.classList.toggle('active', expanded);
        localStorage.setItem('cue_stage_expanded', String(expanded));
        const mainMax = mainContentEl ? (mainContentEl.clientWidth - 28) : 1140;
        panelLayout.stageMaxWidth = expanded ? Math.min(mainMax, 1140) : DEFAULT_PANEL_LAYOUT.stageMaxWidth;
        savePanelLayout();
        applyPanelLayout();
    });
}

// ═══════════════════════════════════════════════
//  Slide Navigation
// ═══════════════════════════════════════════════
prevSlideBtn.addEventListener('click', () => {
    const active = getActivePresentation();
    if (!active) return;

    if (currentSlideIndex > 0) {
        const targetIdx = currentSlideIndex - 1;
        const targetRef = (active.slideRefs && active.slideRefs[targetIdx]) || active.reference || '';
        presentSlide(targetIdx, active.slides[targetIdx], targetRef);
        goLive();
    } else if (!tempPresentation && currentPageIndex > 0) {
        selectPage(currentPageIndex - 1);
        const prevPage = currentData[currentPageIndex];
        presentSlide(prevPage.slides.length - 1, prevPage.slides[prevPage.slides.length - 1]);
        goLive();
    }
});

nextSlideBtn.addEventListener('click', () => {
    const active = getActivePresentation();
    if (!active) return;

    if (currentSlideIndex < active.slides.length - 1) {
        const targetIdx = currentSlideIndex + 1;
        const targetRef = (active.slideRefs && active.slideRefs[targetIdx]) || active.reference || '';
        presentSlide(targetIdx, active.slides[targetIdx], targetRef);
        goLive();
    } else if (!tempPresentation && currentPageIndex < currentData.length - 1) {
        selectPage(currentPageIndex + 1);
        presentSlide(0, currentData[currentPageIndex].slides[0]);
        goLive();
    }
});

// ═══════════════════════════════════════════════
//  Sidebar Tabs (Library | Bible | Lyrics)
// ═══════════════════════════════════════════════
const sidebarTabs = document.querySelectorAll('.sidebar-tab');
const activeContextPill = document.getElementById('activeContextPill');

function switchSidebarTab(tabName) {
    sidebarTabs.forEach(t => {
        const isActive = t.dataset.tab === tabName;
        t.classList.toggle('active', isActive);
        t.setAttribute('aria-selected', String(isActive));
    });

    const panels = {
        library: document.getElementById('tabPanelLibrary'),
        bible: document.getElementById('tabPanelBible'),
        lyrics: document.getElementById('tabPanelLyrics')
    };
    Object.entries(panels).forEach(([key, el]) => {
        if (el) el.classList.toggle('hidden', key !== tabName);
    });

    if (activeContextPill) {
        const labels = { library: 'Library', bible: 'Bible', lyrics: 'Lyrics' };
        activeContextPill.textContent = labels[tabName] || 'Library';
    }

    if (tabName === 'bible' && currentBibleChapterItems.length === 0 && typeof loadBiblePassage === 'function') {
        const idx = parseInt(bibleBookSelect?.value ?? '42', 10);
        const ch = bibleChapterSelect?.value || '3';
        loadBiblePassage(idx, ch, '', false);
    }

    if (tabName === 'lyrics' && typeof ensureTamilSongsLoaded === 'function') {
        ensureTamilSongsLoaded().then(() => {
            if (lyricsSearchResults && !lyricsSearchResults.dataset.loaded) {
                renderSidebarLyricsSearch();
            }
        });
    }
}

sidebarTabs.forEach(tab => {
    tab.addEventListener('click', () => switchSidebarTab(tab.dataset.tab));
});

// ═══════════════════════════════════════════════
//  Panel Resize & Move Layout System (Desktop)
// ═══════════════════════════════════════════════
const DEFAULT_PANEL_LAYOUT = {
    sidebarWidth: 320,
    sidebarSide: 'left',     // 'left' | 'right'
    stageMaxWidth: 860,      // 380..1800 px
    previewSplit: 50,        // 25..75 (% left panel share)
    previewsSwapped: false,  // false = Preview | Live, true = Live | Preview
    stagePosition: 'top'     // 'top' | 'bottom'
};

let panelLayout = (() => {
    try {
        const saved = JSON.parse(localStorage.getItem('cue_panel_layout_v1') || 'null');
        if (saved && typeof saved === 'object') return { ...DEFAULT_PANEL_LAYOUT, ...saved };
    } catch (_) { /* ignore */ }
    const legacyWidth = parseInt(localStorage.getItem('cue_sidebar_width'), 10);
    return {
        ...DEFAULT_PANEL_LAYOUT,
        sidebarWidth: (legacyWidth >= 220 && legacyWidth <= 560) ? legacyWidth : DEFAULT_PANEL_LAYOUT.sidebarWidth
    };
})();

const appContainerEl       = document.getElementById('appContainer');
const mainContentEl        = document.getElementById('mainContent');
const sidebarEl            = document.getElementById('sidebar');
const sidebarResizer       = document.getElementById('sidebarResizer');
const stageResizeRow       = document.getElementById('stageResizeRow');
const dualPreviewSection   = document.getElementById('dualPreviewSection');
const stageEdgeLeftResizer = document.getElementById('stageEdgeLeftResizer');
const stageEdgeRightResizer= document.getElementById('stageEdgeRightResizer');
const previewSplitResizer  = document.getElementById('previewSplitResizer');
const stageVerticalResizer = document.getElementById('stageVerticalResizer');
const swapSidebarSideBtn   = document.getElementById('swapSidebarSideBtn');
const swapStageOrderBtn    = document.getElementById('swapStageOrderBtn');
const resetLayoutBtn       = document.getElementById('resetLayoutBtn');

function isLayoutCustomized() {
    return (
        panelLayout.sidebarWidth !== DEFAULT_PANEL_LAYOUT.sidebarWidth ||
        panelLayout.sidebarSide !== DEFAULT_PANEL_LAYOUT.sidebarSide ||
        panelLayout.stageMaxWidth !== DEFAULT_PANEL_LAYOUT.stageMaxWidth ||
        panelLayout.previewSplit !== DEFAULT_PANEL_LAYOUT.previewSplit ||
        panelLayout.previewsSwapped !== DEFAULT_PANEL_LAYOUT.previewsSwapped ||
        panelLayout.stagePosition !== DEFAULT_PANEL_LAYOUT.stagePosition
    );
}

function savePanelLayout() {
    localStorage.setItem('cue_panel_layout_v1', JSON.stringify(panelLayout));
    localStorage.setItem('cue_sidebar_width', String(panelLayout.sidebarWidth));
}

function applyPanelLayout() {
    if (sidebarEl) {
        sidebarEl.style.width = `${Math.min(560, Math.max(220, panelLayout.sidebarWidth))}px`;
    }
    if (appContainerEl) {
        appContainerEl.classList.toggle('sidebar-right', panelLayout.sidebarSide === 'right');
    }
    if (mainContentEl) {
        mainContentEl.classList.toggle('stage-bottom', panelLayout.stagePosition === 'bottom');
    }
    if (dualPreviewSection) {
        dualPreviewSection.classList.toggle('previews-swapped', Boolean(panelLayout.previewsSwapped));
        const leftPct = Math.min(75, Math.max(25, Number(panelLayout.previewSplit) || 50));
        const rightPct = 100 - leftPct;
        dualPreviewSection.style.setProperty('--preview-left-grow', String(panelLayout.previewsSwapped ? rightPct : leftPct));
        dualPreviewSection.style.setProperty('--preview-right-grow', String(panelLayout.previewsSwapped ? leftPct : rightPct));
    }
    if (stageResizeRow) {
        stageResizeRow.style.setProperty('--stage-max-w', `${Math.min(1800, Math.max(380, Number(panelLayout.stageMaxWidth) || 860))}px`);
    }
    if (resetLayoutBtn) {
        resetLayoutBtn.classList.toggle('hidden', !isLayoutCustomized());
    }
}

// Generic pointer drag helper
function bindPointerDrag(handleEl, axis, onStart, onMove, onEnd) {
    if (!handleEl) return;
    let active = false;
    let state = null;
    handleEl.addEventListener('pointerdown', (e) => {
        if (window.innerWidth <= 768) return;
        e.preventDefault();
        active = true;
        handleEl.classList.add('dragging');
        document.body.classList.add(axis === 'row' ? 'resizing-row' : 'resizing-col');
        handleEl.setPointerCapture(e.pointerId);
        state = onStart ? onStart(e) : null;
    });
    handleEl.addEventListener('pointermove', (e) => {
        if (!active) return;
        onMove(e, state);
    });
    const finish = (e) => {
        if (!active) return;
        active = false;
        handleEl.classList.remove('dragging');
        document.body.classList.remove('resizing-col', 'resizing-row');
        try { handleEl.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
        if (onEnd) onEnd(e, state);
        savePanelLayout();
        applyPanelLayout();
    };
    handleEl.addEventListener('pointerup', finish);
    handleEl.addEventListener('pointercancel', finish);
}

// 1. Sidebar ↔ Main Content resizer (works whether sidebar is on left OR right!)
bindPointerDrag(
    sidebarResizer,
    'col',
    () => null,
    (e) => {
        const raw = panelLayout.sidebarSide === 'right' ? (window.innerWidth - e.clientX) : e.clientX;
        panelLayout.sidebarWidth = Math.round(Math.min(560, Math.max(220, raw)));
        applyPanelLayout();
    }
);

// 2. Left & Right Outer Edge Resizers on Preview Stage
bindPointerDrag(
    stageEdgeLeftResizer,
    'col',
    (e) => ({ startX: e.clientX, startW: stageResizeRow ? stageResizeRow.getBoundingClientRect().width : panelLayout.stageMaxWidth }),
    (e, st) => {
        const mainMax = mainContentEl ? (mainContentEl.clientWidth - 28) : 1400;
        const delta = (st.startX - e.clientX) * 2; // symmetric widening from centered stage
        panelLayout.stageMaxWidth = Math.round(Math.min(mainMax, Math.max(380, st.startW + delta)));
        applyPanelLayout();
    }
);
bindPointerDrag(
    stageEdgeRightResizer,
    'col',
    (e) => ({ startX: e.clientX, startW: stageResizeRow ? stageResizeRow.getBoundingClientRect().width : panelLayout.stageMaxWidth }),
    (e, st) => {
        const mainMax = mainContentEl ? (mainContentEl.clientWidth - 28) : 1400;
        const delta = (e.clientX - st.startX) * 2;
        panelLayout.stageMaxWidth = Math.round(Math.min(mainMax, Math.max(380, st.startW + delta)));
        applyPanelLayout();
    }
);

// 3. Center Splitter between Preview & On Screen panels
bindPointerDrag(
    previewSplitResizer,
    'col',
    () => dualPreviewSection.getBoundingClientRect(),
    (e, rect) => {
        if (!rect || rect.width <= 0) return;
        const pct = ((e.clientX - rect.left) / rect.width) * 100;
        panelLayout.previewSplit = Math.round(Math.min(75, Math.max(25, pct)));
        applyPanelLayout();
    }
);

// 4. Vertical Resizer between Preview Stage & Slide List
bindPointerDrag(
    stageVerticalResizer,
    'row',
    (e) => ({ startY: e.clientY, startW: stageResizeRow ? stageResizeRow.getBoundingClientRect().width : panelLayout.stageMaxWidth }),
    (e, st) => {
        const mainMax = mainContentEl ? (mainContentEl.clientWidth - 28) : 1400;
        const dir = panelLayout.stagePosition === 'bottom' ? -1 : 1;
        // Moving divider down enlarges 16:9 previews when stage is on top (~3.4x width factor)
        const deltaW = (e.clientY - st.startY) * dir * 3.4;
        panelLayout.stageMaxWidth = Math.round(Math.min(mainMax, Math.max(380, st.startW + deltaW)));
        applyPanelLayout();
    }
);

// 5. Header Quick Swap & Reset Buttons
swapSidebarSideBtn?.addEventListener('click', () => {
    panelLayout.sidebarSide = panelLayout.sidebarSide === 'left' ? 'right' : 'left';
    savePanelLayout();
    applyPanelLayout();
    showToast(`Sidebar moved to ${panelLayout.sidebarSide}`);
});

swapStageOrderBtn?.addEventListener('click', () => {
    panelLayout.stagePosition = panelLayout.stagePosition === 'top' ? 'bottom' : 'top';
    savePanelLayout();
    applyPanelLayout();
    showToast(`Preview stage moved to ${panelLayout.stagePosition}`);
});

resetLayoutBtn?.addEventListener('click', () => {
    panelLayout = { ...DEFAULT_PANEL_LAYOUT };
    if (topSection) topSection.classList.remove('stage-expanded');
    if (toggleStageSizeBtn) toggleStageSizeBtn.classList.remove('active');
    localStorage.setItem('cue_stage_expanded', 'false');
    savePanelLayout();
    applyPanelLayout();
    showToast('Panel layout reset to default');
});

// 6. Drag-to-Move Portions via ⋮⋮ Grips (Preview ↔ On Screen, Stage ↔ Slide List)
let draggingPanelType = null;

function setupPanelSwapDrag(gripEl, panelEl, type, partnerEl, onSwap) {
    if (!gripEl || !panelEl || !partnerEl) return;
    gripEl.addEventListener('pointerdown', () => {
        panelEl.setAttribute('draggable', 'true');
    });
    panelEl.addEventListener('dragstart', (e) => {
        if (panelEl.getAttribute('draggable') !== 'true') return;
        draggingPanelType = type;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/cue-panel', type);
        panelEl.classList.add('dragging-panel');
    });
    panelEl.addEventListener('dragend', () => {
        panelEl.setAttribute('draggable', 'false');
        panelEl.classList.remove('dragging-panel');
        partnerEl.classList.remove('drop-target-active');
        draggingPanelType = null;
    });
    partnerEl.addEventListener('dragover', (e) => {
        if (draggingPanelType !== type) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        partnerEl.classList.add('drop-target-active');
    });
    partnerEl.addEventListener('dragleave', () => {
        partnerEl.classList.remove('drop-target-active');
    });
    partnerEl.addEventListener('drop', (e) => {
        if (draggingPanelType !== type) return;
        e.preventDefault();
        e.stopPropagation();
        partnerEl.classList.remove('drop-target-active');
        onSwap();
        savePanelLayout();
        applyPanelLayout();
    });
}

setupPanelSwapDrag(
    document.getElementById('previewDragGrip'),
    document.getElementById('previewPanelWrap'),
    'preview-pair',
    document.getElementById('livePanelWrap'),
    () => { panelLayout.previewsSwapped = !panelLayout.previewsSwapped; showToast('Swapped Preview ↔ On Screen'); }
);
setupPanelSwapDrag(
    document.getElementById('liveDragGrip'),
    document.getElementById('livePanelWrap'),
    'preview-pair',
    document.getElementById('previewPanelWrap'),
    () => { panelLayout.previewsSwapped = !panelLayout.previewsSwapped; showToast('Swapped Preview ↔ On Screen'); }
);
setupPanelSwapDrag(
    document.getElementById('stageDragGrip'),
    topSection,
    'vertical-pair',
    document.getElementById('presentationSection'),
    () => { panelLayout.stagePosition = panelLayout.stagePosition === 'top' ? 'bottom' : 'top'; showToast(`Preview stage moved to ${panelLayout.stagePosition}`); }
);
setupPanelSwapDrag(
    document.getElementById('slidesDragGrip'),
    document.getElementById('presentationSection'),
    'vertical-pair',
    topSection,
    () => { panelLayout.stagePosition = panelLayout.stagePosition === 'top' ? 'bottom' : 'top'; showToast(`Preview stage moved to ${panelLayout.stagePosition}`); }
);

applyPanelLayout();

// ═══════════════════════════════════════════════
//  Folder & Page Copy / Paste Clipboard
// ═══════════════════════════════════════════════
let libraryClipboard = (() => {
    try { return JSON.parse(localStorage.getItem('cue_library_clipboard') || 'null'); } catch (_) { return null; }
})();

const libraryClipboardBar = document.getElementById('libraryClipboardBar');
const clipboardLabel      = document.getElementById('clipboardLabel');
const pasteRootBtn        = document.getElementById('pasteRootBtn');
const clearClipboardBtn   = document.getElementById('clearClipboardBtn');

function saveClipboard(item) {
    libraryClipboard = item;
    if (item) localStorage.setItem('cue_library_clipboard', JSON.stringify(item));
    else localStorage.removeItem('cue_library_clipboard');
    renderClipboardBar();
    renderPageList(currentData);
}

function renderClipboardBar() {
    if (!libraryClipboardBar || !clipboardLabel) return;
    if (!libraryClipboard) {
        libraryClipboardBar.classList.add('hidden');
        return;
    }
    libraryClipboardBar.classList.remove('hidden');
    if (libraryClipboard.type === 'folder') {
        const count = (libraryClipboard.pages || []).length;
        clipboardLabel.textContent = `Folder: "${libraryClipboard.folder.title}" (${count} item${count === 1 ? '' : 's'})`;
    } else {
        clipboardLabel.textContent = `Page: "${libraryClipboard.page.title}"`;
    }
}

function getUniqueFolderCopyName(baseTitle) {
    const existing = new Set(getFolders().map(f => f.title.toLowerCase()));
    const cleanBase = baseTitle.replace(/\s*\(Copy(?:\s+\d+)?\)$/i, '').trim();
    let candidate = `${cleanBase} (Copy)`;
    let n = 2;
    while (existing.has(candidate.toLowerCase())) {
        candidate = `${cleanBase} (Copy ${n++})`;
    }
    return candidate;
}

function copyFolder(folderId) {
    const folder = getFolders().find(f => f.id === folderId);
    if (!folder) return;
    const pagesInside = currentData
        .filter(p => p.folderId === folderId)
        .map(p => ({
            title: p.title,
            subtitle: p.subtitle || '',
            title_en: p.title_en || '',
            slides: [...(p.slides || [])]
        }));
    saveClipboard({
        type: 'folder',
        folder: { title: folder.title },
        pages: pagesInside
    });
    showToast(`Copied folder "${folder.title}" (${pagesInside.length} page${pagesInside.length === 1 ? '' : 's'})`);
}

function copyPageById(pageId) {
    const page = currentData.find(p => String(p.id) === String(pageId));
    if (!page) return;
    saveClipboard({
        type: 'page',
        page: {
            title: page.title,
            subtitle: page.subtitle || '',
            title_en: page.title_en || '',
            slides: [...(page.slides || [])]
        }
    });
    showToast(`Copied page "${page.title}"`);
}

function createCustomPageRecord(srcPage, targetFolderId, seq) {
    return {
        id: `custom_${Date.now()}_${seq}`,
        title: srcPage.title,
        subtitle: srcPage.subtitle || (srcPage.slides[0] ? srcPage.slides[0].split('\n')[0].substring(0, 50) : ''),
        title_en: srcPage.title_en || '',
        folderId: targetFolderId || null,
        slides: [...(srcPage.slides || [])]
    };
}

function pasteClipboardAtRoot() {
    if (!libraryClipboard) return;
    let customArr = JSON.parse(localStorage.getItem('custom_church_pages') || '[]');

    if (libraryClipboard.type === 'folder') {
        const newFolderName = getUniqueFolderCopyName(libraryClipboard.folder.title);
        const newFolderId = `folder_${Date.now()}`;
        customFolders.push({ id: newFolderId, title: newFolderName, isDefault: false });
        localStorage.setItem('church_custom_folders', JSON.stringify(customFolders));
        expandedFolders[newFolderId] = true;
        localStorage.setItem('church_expanded_folders', JSON.stringify(expandedFolders));

        const clonedPages = (libraryClipboard.pages || []).map((p, i) => createCustomPageRecord(p, newFolderId, i));
        clonedPages.forEach(p => {
            currentData.push(p);
            customArr.push(p);
        });
        localStorage.setItem('custom_church_pages', JSON.stringify(customArr));
        saveOrder(); // also calls syncStateToFirebase()
        renderPageList(currentData);
        showToast(`Pasted folder "${newFolderName}" with ${clonedPages.length} page(s)!`);
    } else if (libraryClipboard.type === 'page') {
        const cloned = createCustomPageRecord(libraryClipboard.page, null, 0);
        currentData.unshift(cloned);
        customArr.unshift(cloned);
        localStorage.setItem('custom_church_pages', JSON.stringify(customArr));
        saveOrder();
        renderPageList(currentData);
        const newIdx = currentData.findIndex(p => p.id === cloned.id);
        if (newIdx !== -1) selectPage(newIdx);
        showToast(`Pasted "${cloned.title}"`);
    }
}

function pasteClipboardIntoFolder(targetFolderId) {
    if (!libraryClipboard) return;
    const folder = getFolders().find(f => f.id === targetFolderId);
    if (!folder) return;
    let customArr = JSON.parse(localStorage.getItem('custom_church_pages') || '[]');

    if (libraryClipboard.type === 'folder') {
        const clonedPages = (libraryClipboard.pages || []).map((p, i) => createCustomPageRecord(p, targetFolderId, i));
        clonedPages.forEach(p => {
            currentData.push(p);
            customArr.push(p);
        });
        expandedFolders[targetFolderId] = true;
        localStorage.setItem('church_expanded_folders', JSON.stringify(expandedFolders));
        localStorage.setItem('custom_church_pages', JSON.stringify(customArr));
        saveOrder();
        renderPageList(currentData);
        showToast(`Pasted ${clonedPages.length} page(s) into "${folder.title}"`);
    } else if (libraryClipboard.type === 'page') {
        const cloned = createCustomPageRecord(libraryClipboard.page, targetFolderId, 0);
        currentData.push(cloned);
        customArr.push(cloned);
        expandedFolders[targetFolderId] = true;
        localStorage.setItem('church_expanded_folders', JSON.stringify(expandedFolders));
        localStorage.setItem('custom_church_pages', JSON.stringify(customArr));
        saveOrder();
        renderPageList(currentData);
        const newIdx = currentData.findIndex(p => p.id === cloned.id);
        if (newIdx !== -1) selectPage(newIdx);
        showToast(`Pasted "${cloned.title}" into "${folder.title}"`);
    }
}

pasteRootBtn?.addEventListener('click', pasteClipboardAtRoot);
clearClipboardBtn?.addEventListener('click', () => {
    saveClipboard(null);
    showToast('Clipboard cleared');
});
copyPageBtn?.addEventListener('click', () => {
    if (tempPresentation || currentPageIndex === -1 || !currentData[currentPageIndex]) return;
    copyPageById(currentData[currentPageIndex].id);
});

window.copyFolder = copyFolder;
window.copyPageById = copyPageById;
window.pasteClipboardIntoFolder = pasteClipboardIntoFolder;
renderClipboardBar();

// ═══════════════════════════════════════════════
//  Search Filter
// ═══════════════════════════════════════════════
searchInput.addEventListener('input', () => {
    renderPageList(currentData);
});

if (clearSearchBtn) {
    clearSearchBtn.addEventListener('click', () => {
        searchInput.value = '';
        renderPageList(currentData);
        searchInput.focus();
    });
}

// ═══════════════════════════════════════════════
//  Open Projector, Go Live & Clear
// ═══════════════════════════════════════════════
openProjectorBtn.addEventListener('click', () => {
    window.open('projector.html', 'ChurchProjector', 'width=1280,height=720,menubar=no,toolbar=no,location=no,status=no');
    // Re-share ONLY the LIVE local file media (never un-pushed staged media!)
    setTimeout(() => {
        pushSettingsDirect();
        if (liveLocalBgMedia.objectUrl && liveLocalBgMedia.type !== 'none') {
            broadcastLocalMedia();
        }
    }, 650);
    showToast('Projector window opened!');
});

goLiveBtn.addEventListener('click', goLive);
clearProjectorBtn2.addEventListener('click', clearScreen);

// ═══════════════════════════════════════════════
//  Toast
// ═══════════════════════════════════════════════
let toastTimer = null;
function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2800);
}

// ═══════════════════════════════════════════════
//  Add Custom Text Modal
// ═══════════════════════════════════════════════
const addTextModal       = document.getElementById('addTextModal');
const closeModalBtn      = document.getElementById('closeModalBtn');
const cancelModalBtn     = document.getElementById('cancelModalBtn');
const saveCustomTextBtn  = document.getElementById('saveCustomTextBtn');
const customTitleInput   = document.getElementById('customTitle');
const customContentInput = document.getElementById('customContent');

function populateFolderDropdown() {
    const selectEl = document.getElementById('customFolder');
    if (!selectEl) return;

    selectEl.innerHTML = '<option value="">-- No Folder --</option>';
    getFolders().forEach(folder => {
        const option = document.createElement('option');
        option.value = folder.id;
        option.textContent = folder.title;
        selectEl.appendChild(option);
    });
}

function openModal() {
    editingPageId = null;
    customTitleInput.value = '';
    customContentInput.value = '';

    populateFolderDropdown();
    document.getElementById('customFolder').value = '';

    document.getElementById('addTextModal').querySelector('h3').textContent = 'Add Custom Text';
    addTextModal.classList.remove('hidden');
    setTimeout(() => customTitleInput.focus(), 50);
}

function closeModal() {
    addTextModal.classList.add('hidden');
}

function saveCustomText() {
    const title   = customTitleInput.value.trim() || 'Untitled';
    const content = customContentInput.value.trim();
    if (!content) { showToast('Content cannot be empty'); return; }

    const slides = content.split(/\n\s*\n/).filter(s => s.trim()).map(s => s.trim());
    const folderId = document.getElementById('customFolder').value || null;

    if (editingPageId) {
        let finalPageId = editingPageId;
        if (typeof editingPageId === 'string') {
            const pageObj = currentData.find(p => p.id === editingPageId);
            if (pageObj) {
                pageObj.title = title;
                pageObj.slides = slides;
                pageObj.folderId = folderId;
            }
            let customArr = JSON.parse(localStorage.getItem('custom_church_pages') || '[]');
            const idx = customArr.findIndex(p => p.id === editingPageId);
            if (idx !== -1) {
                customArr[idx].title = title;
                customArr[idx].slides = slides;
                customArr[idx].folderId = folderId;
                localStorage.setItem('custom_church_pages', JSON.stringify(customArr));
            }
            showToast('Page updated successfully!');
        } else {
            const idx = currentData.findIndex(p => p.id === editingPageId);
            if (idx !== -1) {
                deletedPages.push(editingPageId);
                localStorage.setItem('church_deleted_pages', JSON.stringify(deletedPages));

                const newPage = { id: 'custom_' + Date.now(), title, slides, folderId };
                finalPageId = newPage.id;
                currentData[idx] = newPage;

                let customArr = JSON.parse(localStorage.getItem('custom_church_pages') || '[]');
                customArr.push(newPage);
                localStorage.setItem('custom_church_pages', JSON.stringify(customArr));
                showToast('Page updated in position!');
            }
        }

        renderPageList(currentData);
        saveOrder();

        const newIndex = currentData.findIndex(p => p.id === finalPageId);
        if (newIndex !== -1) selectPage(newIndex);
        closeModal();
    } else {
        const newPage = { id: 'custom_' + Date.now(), title, slides, folderId };
        currentData.unshift(newPage);
        let customArr = JSON.parse(localStorage.getItem('custom_church_pages') || '[]');
        customArr.unshift(newPage);
        localStorage.setItem('custom_church_pages', JSON.stringify(customArr));
        showToast('Custom text saved successfully!');

        renderPageList(currentData);
        saveOrder();

        const newIndex = currentData.findIndex(p => p.id === newPage.id);
        if (newIndex !== -1) selectPage(newIndex);
        closeModal();
    }
}

addManualTextBtn.addEventListener('click', openModal);
closeModalBtn.addEventListener('click', closeModal);
cancelModalBtn.addEventListener('click', closeModal);
saveCustomTextBtn.addEventListener('click', saveCustomText);

if (saveTempToLibraryBtn) {
    saveTempToLibraryBtn.addEventListener('click', () => {
        if (!tempPresentation) return;
        openModal();
        customTitleInput.value = tempPresentation.title;
        customContentInput.value = tempPresentation.slides.join('\n\n');
    });
}

customContentInput.addEventListener('click', async () => {
    if (!editingPageId && !customContentInput.value.trim()) {
        try {
            const text = await navigator.clipboard.readText();
            if (text) {
                customContentInput.value = text;
                showToast('Clipboard content pasted!');
            }
        } catch (err) {
            console.error('Failed to read clipboard: ', err);
        }
    }
});

// ═══════════════════════════════════════════════
//  Add/Edit Folder Modal
// ═══════════════════════════════════════════════
let editingFolderId = null;

const folderModal          = document.getElementById('folderModal');
const closeFolderModalBtn  = document.getElementById('closeFolderModalBtn');
const cancelFolderModalBtn = document.getElementById('cancelFolderModalBtn');
const saveFolderBtn        = document.getElementById('saveFolderBtn');
const folderNameInput      = document.getElementById('folderNameInput');

function openFolderEditModal(folderId = null) {
    editingFolderId = folderId;
    const titleEl = document.getElementById('folderModalTitle');

    if (folderId) {
        titleEl.textContent = 'Rename Folder';
        const folder = customFolders.find(f => f.id === folderId);
        folderNameInput.value = folder ? folder.title : '';
    } else {
        titleEl.textContent = 'Create Folder';
        folderNameInput.value = '';
    }

    folderModal.classList.remove('hidden');
    setTimeout(() => folderNameInput.focus(), 50);
}

function closeFolderModal() {
    folderModal.classList.add('hidden');
    editingFolderId = null;
}

if (closeFolderModalBtn) closeFolderModalBtn.addEventListener('click', closeFolderModal);
if (cancelFolderModalBtn) cancelFolderModalBtn.addEventListener('click', closeFolderModal);
if (folderModal) {
    folderModal.addEventListener('click', (e) => {
        if (e.target === folderModal) closeFolderModal();
    });
}

function submitFolderModal() {
    const folderName = folderNameInput.value.trim();
    if (!folderName) { showToast('Folder name cannot be empty'); return; }

    if (editingFolderId) {
        const folder = customFolders.find(f => f.id === editingFolderId);
        if (folder) {
            folder.title = folderName;
            localStorage.setItem('church_custom_folders', JSON.stringify(customFolders));
            syncStateToFirebase();
            showToast('Folder renamed successfully!');
        }
    } else {
        const newFolder = {
            id: 'folder_' + Date.now(),
            title: folderName,
            isDefault: false
        };
        customFolders.push(newFolder);
        localStorage.setItem('church_custom_folders', JSON.stringify(customFolders));
        expandedFolders[newFolder.id] = true;
        localStorage.setItem('church_expanded_folders', JSON.stringify(expandedFolders));
        syncStateToFirebase();
        showToast('Folder created successfully!');
    }

    renderPageList(currentData);
    closeFolderModal();
}

if (saveFolderBtn) saveFolderBtn.addEventListener('click', submitFolderModal);
if (folderNameInput) {
    folderNameInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            submitFolderModal();
        }
    });
}

const addFolderBtn = document.getElementById('addFolderBtn');
if (addFolderBtn) {
    addFolderBtn.addEventListener('click', () => openFolderEditModal(null));
}

function deleteFolder(folderId) {
    if (!confirm('Are you sure you want to delete this folder? Pages inside will not be deleted.')) return;

    customFolders = customFolders.filter(f => f.id !== folderId);
    localStorage.setItem('church_custom_folders', JSON.stringify(customFolders));

    currentData.forEach(page => {
        if (page.folderId === folderId) {
            savePageFolder(page.id, null);
        }
    });

    delete expandedFolders[folderId];
    localStorage.setItem('church_expanded_folders', JSON.stringify(expandedFolders));
    syncStateToFirebase();

    renderPageList(currentData);
    showToast('Folder deleted');
}

editPageBtn.addEventListener('click', () => {
    if (tempPresentation || currentPageIndex === -1) return;
    const page = currentData[currentPageIndex];
    editingPageId = page.id;
    customTitleInput.value = page.title.replace(/^Page \d+ - /, '').replace(/Page \d+ - .* \| /, '');
    customContentInput.value = page.slides.join('\n\n');

    populateFolderDropdown();
    document.getElementById('customFolder').value = page.folderId || '';

    document.getElementById('addTextModal').querySelector('h3').textContent = 'Edit Page';
    addTextModal.classList.remove('hidden');
    setTimeout(() => {
        customTitleInput.focus();
        customTitleInput.select();
    }, 50);
});

deletePageBtn.addEventListener('click', () => {
    if (tempPresentation || currentPageIndex === -1) return;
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

    syncStateToFirebase();
    currentData.splice(currentPageIndex, 1);
    resetControlPanel();
    renderPageList(currentData);
    showToast('Page deleted');
});

addTextModal.addEventListener('click', (e) => { if (e.target === addTextModal) closeModal(); });

const backToSidebarBtn = document.getElementById('backToSidebarBtn');
if (backToSidebarBtn) {
    backToSidebarBtn.addEventListener('click', () => {
        const appContainer = document.querySelector('.app-container');
        if (appContainer) {
            appContainer.classList.remove('view-content');
            appContainer.classList.add('view-sidebar');
        }
    });
}

// ═══════════════════════════════════════════════
//  Bible Tab — Fast CDN Tamil O.V. BSI & KJV + Cascading Pickers
// ═══════════════════════════════════════════════
const TAMIL_CDN_BASE = 'https://cdn.jsdelivr.net/gh/aruljohn/Bible-tamil@main';
const KJV_CDN_BASE   = 'https://cdn.jsdelivr.net/gh/aruljohn/Bible-kjv@master';
const BOLLS_STATIC_BASE = 'https://bolls.life/static/translations';

const bibleBookCache = new Map();       // key: `ta_${bookIdx}` | `en_${bookIdx}`
const fullBibleStaticCache = new Map(); // key: `TBSI` | `TAMOVR` | `KJV`

// Exact chapter counts for all 66 canonical books so Chapter dropdown updates instantly
const BIBLE_CHAPTER_COUNTS = [
    50,40,27,36,34,24,21,4,31,24,22,25,29,36,10,13,10,42,150,31,12,8,66,52,5,48,12,14,3,9,1,4,7,3,3,3,2,14,4,
    28,16,24,21,28,16,16,13,6,6,4,4,5,3,6,4,3,1,13,5,5,3,5,1,1,1,22
];

const BIBLE_BOOK_ALIASES = {
    'gen': 0, 'gn': 0, 'ஆதி': 0,
    'ex': 1, 'exo': 1, 'exod': 1, 'யாத்': 1,
    'lev': 2, 'lv': 2, 'லேவி': 2,
    'num': 3, 'nm': 3, 'எண்': 3,
    'deut': 4, 'dt': 4, 'உபா': 4,
    'josh': 5, 'jos': 5, 'யோசு': 5,
    'judg': 6, 'jdg': 6, 'நியா': 6,
    '1sam': 8, '1sa': 8, '1சாமு': 8,
    '2sam': 9, '2sa': 9, '2சாமு': 9,
    '1kgs': 10, '1ki': 10, '1இரா': 10,
    '2kgs': 11, '2ki': 11, '2இரா': 11,
    '1chr': 12, '1ch': 12, '1நாளா': 12,
    '2chr': 13, '2ch': 13, '2நாளா': 13,
    'neh': 15, 'நெகே': 15,
    'est': 16, 'எஸ்': 16,
    'ps': 18, 'psa': 18, 'psalm': 18, 'psalms': 18, 'சங்': 18,
    'prov': 19, 'pro': 19, 'pr': 19, 'நீதி': 19,
    'eccl': 20, 'ecc': 20, 'பிர': 20,
    'song': 21, 'sos': 21, 'உன்': 21,
    'isa': 22, 'is': 22, 'ஏசா': 22,
    'jer': 23, 'எரே': 23, 'ஏரே': 23,
    'lam': 24, 'புல': 24,
    'ezek': 25, 'eze': 25, 'எசே': 25,
    'dan': 26, 'dn': 26, 'தானி': 26,
    'hos': 27, 'ஓசி': 27,
    'joel': 28, 'யோவே': 28,
    'matt': 39, 'mat': 39, 'mt': 39, 'மத்': 39, 'பரிமத்': 39,
    'mk': 40, 'mrk': 40, 'மாற்': 40,
    'lk': 41, 'luk': 41, 'லூக்': 41, 'பரிலூக்': 41,
    'jn': 42, 'jhn': 42, 'joh': 42, 'யோவா': 42,
    'acts': 43, 'act': 43, 'அப்': 43,
    'rom': 44, 'rm': 44, 'ரோம': 44,
    '1cor': 45, '1co': 45, '1கொரி': 45,
    '2cor': 46, '2co': 46, '2கொரி': 46,
    'gal': 47, 'கலா': 47,
    'eph': 48, 'எபே': 48,
    'phil': 49, 'php': 49, 'பிலி': 49,
    'col': 50, 'கொலோ': 50,
    '1thes': 51, '1th': 51, '1தெச': 51,
    '2thes': 52, '2th': 52, '2தெச': 52,
    '1tim': 53, '1ti': 53, '1தீமோ': 53,
    '2tim': 54, '2ti': 54, '2தீமோ': 54,
    'heb': 57, 'எபி': 57,
    'jas': 58, 'jam': 58, 'யாக்': 58,
    '1pet': 59, '1pe': 59, '1பேது': 59,
    '2pet': 60, '2pe': 60, '2பேது': 60,
    '1jn': 61, '1jo': 61, '1யோவா': 61,
    '2jn': 62, '2jo': 62, '2யோவா': 62,
    '3jn': 63, '3jo': 63, '3யோவா': 63,
    'jude': 64, 'யூதா': 64,
    'rev': 65, 'rv': 65, 'வெளி': 65
};

const bibleTranslation    = document.getElementById('bibleTranslation');
const bibleBookSelect     = document.getElementById('bibleBookSelect');
const bibleChapterSelect  = document.getElementById('bibleChapterSelect');
const bibleVerseSelect    = document.getElementById('bibleVerseSelect');
const bibleSearchInput    = document.getElementById('bibleSearchInput');
const bibleSearchBtn      = document.getElementById('bibleSearchBtn');
const bibleLoadChapterBtn = document.getElementById('bibleLoadChapterBtn');
const bibleVerseResults   = document.getElementById('bibleVerseResults');
const bibleComputedRef    = document.getElementById('bibleComputedRef');
const bibleQuickText      = document.getElementById('bibleQuickText');
const bibleStageBtn       = document.getElementById('bibleStageBtn');
const bibleGoLiveBtn      = document.getElementById('bibleGoLiveBtn');
const bibleSaveBtn        = document.getElementById('bibleSaveBtn');

let currentBibleChapterItems = [];
let currentBibleChapterHeading = '';

function cleanBibleVerseText(raw) {
    return String(raw || '')
        .replace(/<S>.*?<\/S>/gi, '')
        .replace(/<br\s*\/?>/gi, ' ')
        .replace(/<[^>]+>/g, '')
        .replace(/\s+([,.;:!?])/g, '$1')
        .replace(/\s+/g, ' ')
        .trim();
}

function getTamilCdnFileName(bookIdx) {
    const en = BIBLE_BOOKS[bookIdx].en;
    return (en === 'Song of Solomon' ? 'Song of Songs' : en) + '.json';
}

function getKjvCdnFileName(bookIdx) {
    return BIBLE_BOOKS[bookIdx].en.replace(/\s+/g, '') + '.json';
}

function getBollsStaticSlug(mode) {
    if (mode === 'en') return 'KJV';
    if (mode === 'tamovr') return 'TAMOVR';
    return 'TBSI';
}

function formatSingleVerseRef(bookIdx, chapter, verse, mode = bibleTranslation?.value || 'ta') {
    const book = BIBLE_BOOKS[bookIdx] || BIBLE_BOOKS[42];
    const name = mode === 'en' ? book.en : (mode === 'both' ? `${book.ta} / ${book.en}` : book.ta);
    return (verse !== '' && verse !== null && verse !== undefined)
        ? `${name} ${chapter}:${verse}`
        : `${name} ${chapter}`;
}

function populateBibleBooks(defaultBookIdx = '42') {
    if (!bibleBookSelect) return;
    const mode = bibleTranslation ? bibleTranslation.value : 'ta';
    const currentVal = bibleBookSelect.value !== '' ? bibleBookSelect.value : String(defaultBookIdx);
    bibleBookSelect.innerHTML = '';

    BIBLE_BOOKS.forEach((book, idx) => {
        const opt = document.createElement('option');
        opt.value = String(idx);
        if (mode === 'en') opt.textContent = book.en;
        else if (mode === 'both') opt.textContent = `${book.ta} (${book.en})`;
        else opt.textContent = book.ta;
        bibleBookSelect.appendChild(opt);
    });

    bibleBookSelect.value = currentVal;
    populateBibleChapters(parseInt(bibleBookSelect.value, 10) || 42, bibleChapterSelect?.value || '3');
}

function populateBibleChapters(bookIdx, preferredChapter = '1') {
    if (!bibleChapterSelect) return;
    const total = BIBLE_CHAPTER_COUNTS[bookIdx] || 1;
    const wanted = Math.min(total, Math.max(1, parseInt(preferredChapter, 10) || 1));

    bibleChapterSelect.innerHTML = '';
    for (let c = 1; c <= total; c++) {
        const opt = document.createElement('option');
        opt.value = String(c);
        opt.textContent = `Ch ${c}`;
        bibleChapterSelect.appendChild(opt);
    }
    bibleChapterSelect.value = String(wanted);
    updateComputedBibleRef();
}

function populateBibleVersesDropdown(verseNumbers, preferredVerse = '') {
    if (!bibleVerseSelect) return;
    bibleVerseSelect.innerHTML = '';

    const allOpt = document.createElement('option');
    allOpt.value = '';
    allOpt.textContent = 'All verses';
    bibleVerseSelect.appendChild(allOpt);

    verseNumbers.forEach(num => {
        const opt = document.createElement('option');
        opt.value = String(num);
        opt.textContent = `Verse ${num}`;
        bibleVerseSelect.appendChild(opt);
    });

    if (preferredVerse && verseNumbers.includes(Number(preferredVerse))) {
        bibleVerseSelect.value = String(preferredVerse);
    } else {
        bibleVerseSelect.value = '';
    }
    updateComputedBibleRef();
}

function getFormattedBibleRef() {
    const idx = parseInt(bibleBookSelect?.value ?? '42', 10);
    const ch = bibleChapterSelect?.value || '1';
    const vs = bibleVerseSelect?.value || '';
    return formatSingleVerseRef(idx, ch, vs);
}

function updateComputedBibleRef() {
    if (bibleComputedRef) bibleComputedRef.textContent = getFormattedBibleRef();
}

function findBookIndexByQuery(rawQuery) {
    const q = rawQuery.replace(/\./g, '').replace(/\s+/g, ' ').trim();
    const keyNoSpace = q.toLowerCase().replace(/\s+/g, '');

    if (BIBLE_BOOK_ALIASES[keyNoSpace] !== undefined) {
        return BIBLE_BOOK_ALIASES[keyNoSpace];
    }

    const low = q.toLowerCase();
    let idx = BIBLE_BOOKS.findIndex(b => b.en.toLowerCase() === low || b.ta === q);
    if (idx !== -1) return idx;

    idx = BIBLE_BOOKS.findIndex(b => b.en.toLowerCase().startsWith(low) || b.ta.startsWith(q));
    if (idx !== -1) return idx;

    return BIBLE_BOOKS.findIndex(b => b.ta.includes(q) || b.en.toLowerCase().includes(low));
}

function parseVerseFilter(verseSpec) {
    const clean = String(verseSpec || '').trim();
    if (!clean) return null;

    const wanted = new Set();
    clean.split(',').forEach(part => {
        const range = part.trim().match(/^(\d+)\s*-\s*(\d+)$/);
        if (range) {
            const start = Math.min(Number(range[1]), Number(range[2]));
            const end = Math.max(Number(range[1]), Number(range[2]));
            for (let v = start; v <= end; v++) wanted.add(v);
        } else if (/^\d+$/.test(part.trim())) {
            wanted.add(Number(part.trim()));
        }
    });
    return wanted.size > 0 ? wanted : null;
}

// Fetch an entire book once via fast, zero-429 jsDelivr CDN
async function fetchCdnBookChapters(langKey, bookIdx) {
    const cacheKey = `${langKey}_${bookIdx}`;
    if (bibleBookCache.has(cacheKey)) return bibleBookCache.get(cacheKey);

    const url = langKey === 'en'
        ? `${KJV_CDN_BASE}/${encodeURIComponent(getKjvCdnFileName(bookIdx))}`
        : `${TAMIL_CDN_BASE}/${encodeURIComponent(getTamilCdnFileName(bookIdx))}`;

    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    const chapterMap = new Map();
    (data.chapters || []).forEach(chObj => {
        const cNum = Number(chObj.chapter);
        const verses = (chObj.verses || []).map(v => ({
            verse: Number(v.verse),
            text: cleanBibleVerseText(v.text)
        })).filter(v => v.text.length > 0);
        chapterMap.set(cNum, verses);
    });

    bibleBookCache.set(cacheKey, chapterMap);
    return chapterMap;
}

async function fetchFullStaticTranslation(slug) {
    if (fullBibleStaticCache.has(slug)) return fullBibleStaticCache.get(slug);
    const res = await fetch(`${BOLLS_STATIC_BASE}/${slug}.json`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error('Invalid Bible archive format');
    fullBibleStaticCache.set(slug, data);
    return data;
}

async function fetchChapterVerses(mode, bookIdx, chapterNum) {
    const bookId = bookIdx + 1;
    const ch = Number(chapterNum);

    if (mode === 'tamovr') {
        const all = await fetchFullStaticTranslation('TAMOVR');
        return all
            .filter(r => Number(r.book) === bookId && Number(r.chapter) === ch)
            .sort((a, b) => Number(a.verse) - Number(b.verse))
            .map(r => ({ verse: Number(r.verse), text: cleanBibleVerseText(r.text) }))
            .filter(r => r.text.length > 0);
    }

    const langKey = mode === 'en' ? 'en' : 'ta';
    const bookMap = await fetchCdnBookChapters(langKey, bookIdx);
    return bookMap.get(ch) || [];
}

function stageChapterAndSelectVerse(chapterItems, headingLabel, selectedVerseNum = null, pushLive = false) {
    if (!chapterItems.length) return;
    const slides = chapterItems.map(it => it.slideText);
    const refs = chapterItems.map(it => it.ref);
    loadTempPresentation(headingLabel, slides, 'bible', headingLabel, refs);

    let slideIdx = 0;
    if (selectedVerseNum !== null && selectedVerseNum !== '') {
        const foundIdx = chapterItems.findIndex(it => it.verse === Number(selectedVerseNum));
        if (foundIdx !== -1) slideIdx = foundIdx;
    }

    presentSlide(slideIdx, slides[slideIdx], refs[slideIdx]);
    if (pushLive) goLive();

    // Highlight matching card in sidebar
    if (bibleVerseResults) {
        bibleVerseResults.querySelectorAll('.bible-verse-card').forEach(card => {
            const isMatch = selectedVerseNum !== null && selectedVerseNum !== '' && Number(card.dataset.verse) === Number(selectedVerseNum);
            card.classList.toggle('is-selected', isMatch);
            if (isMatch) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
    }
}

function renderBibleVerseCards(items, headingLabel, selectedVerseNum = null, sourceChapterItems = null) {
    if (!bibleVerseResults) return;
    if (!items || items.length === 0) {
        bibleVerseResults.innerHTML = '<div class="lyrics-status-box">No matching verses found.</div>';
        return;
    }

    bibleVerseResults.innerHTML = '';

    const toolbar = document.createElement('div');
    toolbar.className = 'bible-results-toolbar';
    toolbar.innerHTML = `<span class="bible-results-count">${escapeHtml(headingLabel)} · ${items.length} verse${items.length === 1 ? '' : 's'}</span>`;

    const loadAllBtn = document.createElement('button');
    loadAllBtn.type = 'button';
    loadAllBtn.className = 'tool-link-btn';
    loadAllBtn.textContent = 'Stage All';
    loadAllBtn.title = 'Load all listed verses to stage (1 slide per verse)';
    loadAllBtn.onclick = () => {
        const target = sourceChapterItems || items;
        stageChapterAndSelectVerse(target, headingLabel, selectedVerseNum, false);
        showToast(`Loaded ${target.length} verse(s) onto stage`);
    };
    toolbar.appendChild(loadAllBtn);
    bibleVerseResults.appendChild(toolbar);

    items.forEach(item => {
        const card = document.createElement('div');
        card.className = 'bible-verse-card';
        if (item.verse !== undefined) card.dataset.verse = String(item.verse);
        if (selectedVerseNum !== null && selectedVerseNum !== '' && item.verse === Number(selectedVerseNum)) {
            card.classList.add('is-selected');
        }

        const head = document.createElement('div');
        head.className = 'bible-verse-card-head';
        head.innerHTML = `<span class="bible-verse-ref">${escapeHtml(item.ref)}</span>`;

        const textEl = document.createElement('div');
        textEl.className = 'bible-verse-text';
        textEl.textContent = item.primaryText;

        card.appendChild(head);
        card.appendChild(textEl);

        if (item.secondaryText) {
            const enEl = document.createElement('div');
            enEl.className = 'bible-verse-en';
            enEl.textContent = item.secondaryText;
            card.appendChild(enEl);
        }

        const selectThisVerse = (pushLive) => {
            if (sourceChapterItems && item.verse !== undefined) {
                if (bibleVerseSelect && [...bibleVerseSelect.options].some(o => o.value === String(item.verse))) {
                    bibleVerseSelect.value = String(item.verse);
                    updateComputedBibleRef();
                }
                stageChapterAndSelectVerse(sourceChapterItems, currentBibleChapterHeading || headingLabel, item.verse, pushLive);
            } else {
                loadTempPresentation(item.ref, [item.slideText], 'bible', item.ref, [item.ref]);
                presentSlide(0, item.slideText, item.ref);
                if (pushLive) goLive();
            }
        };

        const actions = document.createElement('div');
        actions.className = 'bible-verse-actions';

        const previewBtn = document.createElement('button');
        previewBtn.type = 'button';
        previewBtn.className = 'bible-mini-btn';
        previewBtn.textContent = 'Preview';
        previewBtn.onclick = (e) => { e.stopPropagation(); selectThisVerse(false); };

        const liveBtn = document.createElement('button');
        liveBtn.type = 'button';
        liveBtn.className = 'bible-mini-btn bible-mini-btn--live';
        liveBtn.textContent = 'Go Live';
        liveBtn.onclick = (e) => { e.stopPropagation(); selectThisVerse(true); };

        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'bible-mini-btn';
        saveBtn.textContent = 'Save';
        saveBtn.onclick = (e) => {
            e.stopPropagation();
            openModal();
            customTitleInput.value = item.ref;
            customContentInput.value = `${item.slideText}\n\n— ${item.ref}`;
        };

        actions.appendChild(previewBtn);
        actions.appendChild(liveBtn);
        actions.appendChild(saveBtn);
        card.appendChild(actions);

        card.onclick = () => selectThisVerse(false);
        card.ondblclick = () => selectThisVerse(true);

        bibleVerseResults.appendChild(card);
    });
}

async function loadBiblePassage(bookIdx, chapterNum, verseSpec = '', autoStage = true) {
    const mode = bibleTranslation?.value || 'ta';
    const chapter = Math.min(BIBLE_CHAPTER_COUNTS[bookIdx] || 1, Math.max(1, parseInt(chapterNum, 10) || 1));
    const wantedSet = parseVerseFilter(verseSpec);
    const singleVerse = (wantedSet && wantedSet.size === 1) ? [...wantedSet][0] : null;
    const chapterHeading = formatSingleVerseRef(bookIdx, chapter, '', mode);

    if (bibleVerseResults) {
        bibleVerseResults.innerHTML = `<div class="lyrics-status-box">Loading ${escapeHtml(chapterHeading)}...</div>`;
    }
    if (bibleSearchBtn) bibleSearchBtn.disabled = true;

    try {
        let allItems = [];
        if (mode === 'both') {
            const [taVerses, enVerses] = await Promise.all([
                fetchChapterVerses('ta', bookIdx, chapter),
                fetchChapterVerses('en', bookIdx, chapter)
            ]);
            const enMap = new Map(enVerses.map(v => [v.verse, v.text]));
            allItems = taVerses.map(v => {
                const enTxt = enMap.get(v.verse) || '';
                return {
                    verse: v.verse,
                    ref: formatSingleVerseRef(bookIdx, chapter, v.verse, mode),
                    primaryText: v.text,
                    secondaryText: enTxt,
                    slideText: enTxt ? `${v.text}\n\n${enTxt}` : v.text
                };
            });
        } else {
            const verses = await fetchChapterVerses(mode, bookIdx, chapter);
            allItems = verses.map(v => ({
                verse: v.verse,
                ref: formatSingleVerseRef(bookIdx, chapter, v.verse, mode),
                primaryText: v.text,
                secondaryText: '',
                slideText: v.text
            }));
        }

        currentBibleChapterItems = allItems;
        currentBibleChapterHeading = chapterHeading;

        // Populate Verse dropdown with exact verses of this chapter
        populateBibleVersesDropdown(allItems.map(it => it.verse), singleVerse !== null ? String(singleVerse) : '');

        if (allItems.length === 0) {
            bibleVerseResults.innerHTML = `<div class="lyrics-status-box">No verses found for ${escapeHtml(chapterHeading)}.</div>`;
            return;
        }

        // For multi-verse ranges like "1-5", show only that slice in sidebar; for single verse or full chapter, show the full chapter so operator can tap adjacent verses effortlessly!
        const isMultiRange = wantedSet && wantedSet.size > 1;
        const displayItems = isMultiRange ? allItems.filter(it => wantedSet.has(it.verse)) : allItems;
        const displayHeading = isMultiRange ? formatSingleVerseRef(bookIdx, chapter, String(verseSpec).trim(), mode) : chapterHeading;

        renderBibleVerseCards(displayItems, displayHeading, singleVerse, allItems);

        if (autoStage) {
            stageChapterAndSelectVerse(
                isMultiRange ? displayItems : allItems,
                displayHeading,
                isMultiRange ? displayItems[0]?.verse : singleVerse,
                false
            );
        }
    } catch (e) {
        console.error('Bible CDN fetch failed:', e);
        bibleVerseResults.innerHTML = `<div class="lyrics-status-box lyrics-status-box--error">Could not load scripture (${escapeHtml(e.message)}). Check your internet connection or use Manual Quick Display below.</div>`;
    } finally {
        if (bibleSearchBtn) bibleSearchBtn.disabled = false;
    }
}

async function searchBibleKeyword(query) {
    const mode = bibleTranslation?.value || 'ta';
    const slug = getBollsStaticSlug(mode === 'both' ? 'ta' : mode);
    if (bibleVerseResults) {
        bibleVerseResults.innerHTML = `<div class="lyrics-status-box">Searching "${escapeHtml(query)}"...${fullBibleStaticCache.has(slug) ? '' : '<br><small style="opacity:0.75;">Loading full Bible index once for fast offline search...</small>'}</div>`;
    }
    if (bibleSearchBtn) bibleSearchBtn.disabled = true;

    try {
        const allVerses = await fetchFullStaticTranslation(slug);
        const lowQ = query.toLowerCase();
        const matches = [];
        let total = 0;

        for (let i = 0; i < allVerses.length; i++) {
            const row = allVerses[i];
            const cleanTxt = cleanBibleVerseText(row.text);
            if (cleanTxt.toLowerCase().includes(lowQ)) {
                total++;
                if (matches.length < 40) {
                    const bIdx = Math.max(0, Math.min(65, Number(row.book) - 1));
                    matches.push({
                        verse: Number(row.verse),
                        ref: formatSingleVerseRef(bIdx, row.chapter, row.verse, mode === 'both' ? 'ta' : mode),
                        primaryText: cleanTxt,
                        secondaryText: '',
                        slideText: cleanTxt
                    });
                }
            }
        }

        const label = `Results for "${query}" (${total} total${total > 40 ? ', showing first 40' : ''})`;
        renderBibleVerseCards(matches, label, null, null);
    } catch (e) {
        console.error('Bible keyword search failed:', e);
        bibleVerseResults.innerHTML = `<div class="lyrics-status-box lyrics-status-box--error">Search failed (${escapeHtml(e.message)}). Try picking Book → Chapter → Verse directly above.</div>`;
    } finally {
        if (bibleSearchBtn) bibleSearchBtn.disabled = false;
    }
}

function handleBibleSearch() {
    const raw = (bibleSearchInput?.value || '').trim();
    if (!raw) {
        const idx = parseInt(bibleBookSelect?.value ?? '42', 10);
        const ch = bibleChapterSelect?.value || '1';
        const vs = bibleVerseSelect?.value || '';
        loadBiblePassage(idx, ch, vs, true);
        return;
    }

    // Parse references like "John 3:16", "1 John 4:8", "சங்.23:1-6", "யோவான் 3:16,18", "Ps 23"
    const match = raw.match(/^([1-3]?\s*[^\d:\.]+?)\.?\s*(\d+)(?:\s*:\s*([\d,\-\s]+))?$/);
    if (match) {
        const foundIdx = findBookIndexByQuery(match[1]);
        if (foundIdx !== -1) {
            if (bibleBookSelect) bibleBookSelect.value = String(foundIdx);
            populateBibleChapters(foundIdx, match[2]);
            loadBiblePassage(foundIdx, match[2], (match[3] || '').trim(), true);
            return;
        }
    }

    searchBibleKeyword(raw);
}

// ── Cascading Dropdown Events: instant Book → Chapter → Verse flow! ──
if (bibleTranslation) {
    bibleTranslation.addEventListener('change', () => {
        const currentBook = bibleBookSelect?.value || '42';
        const currentCh = bibleChapterSelect?.value || '3';
        const currentVs = bibleVerseSelect?.value || '';
        populateBibleBooks(currentBook);
        populateBibleChapters(parseInt(currentBook, 10), currentCh);
        loadBiblePassage(parseInt(currentBook, 10), currentCh, currentVs, true);
    });
}

if (bibleBookSelect) {
    bibleBookSelect.addEventListener('change', () => {
        const idx = parseInt(bibleBookSelect.value, 10) || 0;
        if (bibleSearchInput) bibleSearchInput.value = '';
        populateBibleChapters(idx, '1');
        loadBiblePassage(idx, '1', '', true);
    });
}

if (bibleChapterSelect) {
    bibleChapterSelect.addEventListener('change', () => {
        const idx = parseInt(bibleBookSelect?.value ?? '42', 10);
        const ch = bibleChapterSelect.value || '1';
        if (bibleSearchInput) bibleSearchInput.value = '';
        loadBiblePassage(idx, ch, '', true);
    });
}

if (bibleVerseSelect) {
    bibleVerseSelect.addEventListener('change', () => {
        const idx = parseInt(bibleBookSelect?.value ?? '42', 10);
        const ch = bibleChapterSelect?.value || '1';
        const vs = bibleVerseSelect.value;
        updateComputedBibleRef();

        if (currentBibleChapterItems.length > 0 && currentBibleChapterHeading === formatSingleVerseRef(idx, ch, '')) {
            stageChapterAndSelectVerse(currentBibleChapterItems, currentBibleChapterHeading, vs === '' ? null : vs, false);
        } else {
            loadBiblePassage(idx, ch, vs, true);
        }
    });
}

if (bibleSearchBtn) bibleSearchBtn.addEventListener('click', handleBibleSearch);
if (bibleLoadChapterBtn) {
    bibleLoadChapterBtn.addEventListener('click', () => {
        const idx = parseInt(bibleBookSelect?.value ?? '42', 10);
        const ch = bibleChapterSelect?.value || '1';
        if (bibleSearchInput) bibleSearchInput.value = '';
        if (bibleVerseSelect) bibleVerseSelect.value = '';
        loadBiblePassage(idx, ch, '', true);
    });
}
if (bibleSearchInput) {
    bibleSearchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            handleBibleSearch();
        }
    });
}

function sendQuickBibleVerse(pushLive = false) {
    const text = (bibleQuickText?.value || '').trim();
    if (!text) {
        showToast('Enter or paste a Bible verse in Quick Display first');
        if (bibleQuickText) bibleQuickText.focus();
        return;
    }
    const ref = getFormattedBibleRef();
    const slides = text.split(/\n\s*\n/).filter(s => s.trim()).map(s => s.trim());
    loadTempPresentation(ref, slides, 'bible', ref, slides.map(() => ref));
    presentSlide(0, slides[0], ref);
    if (pushLive) goLive();
}

if (bibleStageBtn) bibleStageBtn.addEventListener('click', () => sendQuickBibleVerse(false));
if (bibleGoLiveBtn) bibleGoLiveBtn.addEventListener('click', () => sendQuickBibleVerse(true));
if (bibleSaveBtn) {
    bibleSaveBtn.addEventListener('click', () => {
        const text = (bibleQuickText?.value || '').trim();
        if (!text) {
            showToast('Enter or paste a verse to save');
            if (bibleQuickText) bibleQuickText.focus();
            return;
        }
        const ref = getFormattedBibleRef();
        openModal();
        customTitleInput.value = ref;
        customContentInput.value = `${text}\n\n— ${ref}`;
    });
}

populateBibleBooks('42');

// ═══════════════════════════════════════════════
//  Nav Tabs, Popups & Header Utilities
// ═══════════════════════════════════════════════
const navTabs = document.querySelectorAll('.nav-tab');
const navPopups = document.querySelectorAll('.nav-popup');
const shortcutsBtn = document.getElementById('shortcutsBtn');
const shortcutsPopover = document.getElementById('shortcutsPopover');
const quickBgBtn = document.getElementById('quickBgBtn');

function closeAllNavPopups() {
    navPopups.forEach(p => p.classList.add('hidden'));
    navTabs.forEach(t => t.classList.remove('active'));
}

function openNavPopupById(popupId) {
    const targetPopup = document.getElementById(popupId);
    const targetTab = document.querySelector(`.nav-tab[data-popup="${popupId}"]`);
    if (!targetPopup) return;
    closeAllNavPopups();
    targetPopup.classList.remove('hidden');
    if (targetTab) targetTab.classList.add('active');
}

navTabs.forEach(tab => {
    tab.addEventListener('click', (e) => {
        e.stopPropagation();
        const targetId = tab.getAttribute('data-popup');
        const popup = document.getElementById(targetId);
        const wasOpen = popup && !popup.classList.contains('hidden');

        closeAllNavPopups();
        if (shortcutsPopover) shortcutsPopover.classList.add('hidden');

        if (popup && !wasOpen) {
            popup.classList.remove('hidden');
            tab.classList.add('active');
        }
    });
});

if (quickBgBtn) {
    quickBgBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const popup = document.getElementById('popupBgMedia');
        if (popup && !popup.classList.contains('hidden')) {
            closeAllNavPopups();
        } else {
            openNavPopupById('popupBgMedia');
        }
    });
}

if (shortcutsBtn && shortcutsPopover) {
    shortcutsBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        shortcutsPopover.classList.toggle('hidden');
    });
}

document.addEventListener('click', (e) => {
    if (!e.target.closest('.nav-tab-wrap') && !e.target.closest('#quickBgBtn') && !e.target.closest('#headerCountdownPill')) {
        closeAllNavPopups();
    }
    if (shortcutsPopover && !e.target.closest('#shortcutsWrap')) {
        shortcutsPopover.classList.add('hidden');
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
            saveSettings(false);
        }

        closeAllNavPopups();
    });
});

// Auto-save Default Screen Text inputs on Enter / typing (exclude #newPresetNameInput)
document.querySelectorAll('#defSub1, #defSub2, #defMain, #defLoc').forEach(input => {
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            saveSettings(false);
            closeAllNavPopups();
        }
    });
    input.addEventListener('input', () => {
        pushSettingsDirect();
        debouncedSaveSettings();
    });
});

// Color pickers (direct 0ms update to previews & local projector + debounced Firebase sync)
document.querySelectorAll('.nav-popup-field input[type="color"]').forEach(input => {
    input.addEventListener('input', () => {
        if (input.id === 'textColor') useCustomTextColor = true;
        applyAppearanceToPreviews();
        pushSettingsDirect();
        debouncedSaveSettings();
    });
});

// Gradient & text color presets
document.querySelectorAll('#bgGradientPresets .swatch-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const startEl = document.getElementById('bgGradientStart');
        const endEl = document.getElementById('bgGradientEnd');
        if (startEl) startEl.value = btn.dataset.start;
        if (endEl) endEl.value = btn.dataset.end;
        applyAppearanceToPreviews();
        saveSettings(false);
    });
});

document.querySelectorAll('#textColorPresets .swatch-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const textColorEl = document.getElementById('textColor');
        if (textColorEl) textColorEl.value = btn.dataset.color;
        useCustomTextColor = true;
        applyAppearanceToPreviews();
        saveSettings(false);
    });
});

// ═══════════════════════════════════════════════
//  Background Media Controls (Staged in Preview → Go Live!)
// ═══════════════════════════════════════════════
const mediaTypeBtns        = document.querySelectorAll('.media-type-btn');
const bgMediaUrlInput      = document.getElementById('bgMediaUrl');
const applyBgMediaUrlBtn   = document.getElementById('applyBgMediaUrlBtn');
const bgMediaFileInput     = document.getElementById('bgMediaFileInput');
const chooseBgMediaFileBtn = document.getElementById('chooseBgMediaFileBtn');
const clearBgMediaBtn      = document.getElementById('clearBgMediaBtn');
const bgMediaThumbWrap     = document.getElementById('bgMediaThumbWrap');
const bgMediaThumbImg      = document.getElementById('bgMediaThumbImg');
const bgMediaThumbVideo    = document.getElementById('bgMediaThumbVideo');
const bgMediaThumbLabel    = document.getElementById('bgMediaThumbLabel');
const bgDimSlider          = document.getElementById('bgDimSlider');
const bgDimValue           = document.getElementById('bgDimValue');
const bgBlurSlider         = document.getElementById('bgBlurSlider');
const bgBlurValue          = document.getElementById('bgBlurValue');
const bgVideoLoop          = document.getElementById('bgVideoLoop');
const bgVideoMute          = document.getElementById('bgVideoMute');
const bgHideDefaultText    = document.getElementById('bgHideDefaultText');
const bgMediaStagePill     = document.getElementById('bgMediaStagePill');
const bgMediaActiveDot     = document.getElementById('bgMediaActiveDot');
const quickBgDot           = document.getElementById('quickBgDot');
const quickBgLabel         = document.getElementById('quickBgLabel');

// Broadcast ONLY live local media to the projector window
function broadcastLocalMedia() {
    if (!localMediaChannel) return;
    localMediaChannel.postMessage({
        type: liveLocalBgMedia.type,
        objectUrl: liveLocalBgMedia.objectUrl,
        dim: liveBgMedia.dim,
        blur: liveBgMedia.blur,
        loop: liveBgMedia.loop,
        mute: liveBgMedia.mute,
        hideDefaultText: Boolean(liveBgMedia.hideDefaultText)
    });
}

function renderMediaLayer(img, vid, dimEl, snap) {
    const isMediaActive = snap.type !== 'none' && Boolean(snap.src);
    if (img && vid) {
        if (snap.type === 'image' && isMediaActive) {
            if (img.getAttribute('src') !== snap.src) img.src = snap.src;
            img.style.filter = snap.blur > 0 ? `blur(${snap.blur}px)` : 'none';
            img.classList.remove('hidden');
            vid.classList.add('hidden');
            vid.pause();
        } else if (snap.type === 'video' && isMediaActive) {
            if (vid.getAttribute('src') !== snap.src) vid.src = snap.src;
            vid.loop = snap.loop;
            vid.muted = true; // always muted in admin preview panels
            vid.style.filter = snap.blur > 0 ? `blur(${snap.blur}px)` : 'none';
            vid.classList.remove('hidden');
            vid.play().catch(() => { /* ignore autoplay block */ });
            img.classList.add('hidden');
        } else {
            img.classList.add('hidden');
            vid.classList.add('hidden');
            vid.pause();
        }
    }
    if (dimEl) {
        dimEl.style.background = isMediaActive ? `rgba(0, 0, 0, ${snap.dim / 100})` : 'rgba(0, 0, 0, 0)';
    }
}

function applyAppearanceToPreviews() {
    const start = document.getElementById('bgGradientStart')?.value || '#10172b';
    const end = document.getElementById('bgGradientEnd')?.value || '#040711';
    const textColor = document.getElementById('textColor')?.value || '#ffffff';

    const grad = `radial-gradient(circle at center, ${start} 0%, ${end} 100%)`;
    [stagedPreviewBox, livePreviewBox].forEach(box => {
        if (box) box.style.background = grad;
    });
    if (stagedPreviewContent) stagedPreviewContent.style.color = textColor;
    if (livePreviewContent) livePreviewContent.style.color = textColor;

    const stagedSnap = getBgMediaSnapshot(stagedBgMedia, stagedLocalBgMedia);
    const liveSnap = getBgMediaSnapshot(liveBgMedia, liveLocalBgMedia);
    const isStagedMediaActive = stagedSnap.type !== 'none' && Boolean(stagedSnap.src);
    const isLiveMediaActive = liveSnap.type !== 'none' && Boolean(liveSnap.src);
    const bgDirty = isBgMediaDirty();

    // Sync tab/header badges (reflect live state, dot glows if either staged or live has media)
    if (bgMediaActiveDot) bgMediaActiveDot.classList.toggle('hidden', !(isLiveMediaActive || bgDirty));
    if (quickBgDot) quickBgDot.classList.toggle('is-media', isLiveMediaActive);
    if (quickBgLabel) {
        quickBgLabel.textContent = bgDirty
            ? 'Bg Staged'
            : (liveSnap.type === 'image' ? 'Image' : (liveSnap.type === 'video' ? 'Video' : 'Gradient'));
    }
    if (bgMediaStagePill) {
        bgMediaStagePill.textContent = bgDirty ? 'Staged · Go Live' : (isLiveMediaActive ? 'Live' : 'Preview → Go Live');
        bgMediaStagePill.className = `status-pill ${bgDirty ? 'status-pill--staged' : (isLiveMediaActive ? 'status-pill--live' : 'status-pill--ready')}`;
    }

    // Update type segment highlight to show STAGED selection
    mediaTypeBtns.forEach(b => b.classList.toggle('active', b.dataset.mediaType === (isStagedMediaActive ? stagedSnap.type : stagedBgMedia.type)));

    // Thumbnail strip inside popup shows STAGED media
    if (bgMediaThumbWrap && bgMediaThumbImg && bgMediaThumbVideo) {
        bgMediaThumbWrap.classList.toggle('hidden', !isStagedMediaActive);
        if (stagedSnap.type === 'image' && isStagedMediaActive) {
            bgMediaThumbImg.src = stagedSnap.src;
            bgMediaThumbImg.classList.remove('hidden');
            bgMediaThumbVideo.classList.add('hidden');
            bgMediaThumbVideo.removeAttribute('src');
        } else if (stagedSnap.type === 'video' && isStagedMediaActive) {
            if (bgMediaThumbVideo.getAttribute('src') !== stagedSnap.src) bgMediaThumbVideo.src = stagedSnap.src;
            bgMediaThumbVideo.loop = stagedSnap.loop;
            bgMediaThumbVideo.muted = true;
            bgMediaThumbVideo.classList.remove('hidden');
            bgMediaThumbImg.classList.add('hidden');
            bgMediaThumbImg.removeAttribute('src');
        } else {
            bgMediaThumbImg.classList.add('hidden');
            bgMediaThumbVideo.classList.add('hidden');
        }
        if (bgMediaThumbLabel) {
            bgMediaThumbLabel.textContent = stagedSnap.isLocal ? `Local: ${stagedSnap.label}` : stagedSnap.label;
        }
    }

    // Left Preview box shows STAGED media; right On Screen box shows LIVE media ONLY!
    renderMediaLayer(
        document.getElementById('stagedBgImg'),
        document.getElementById('stagedBgVideo'),
        document.getElementById('stagedBgDim'),
        stagedSnap
    );
    renderMediaLayer(
        document.getElementById('liveBgImg'),
        document.getElementById('liveBgVideo'),
        document.getElementById('liveBgDim'),
        liveSnap
    );

    updatePreviewBoxesUI();
}

function clearStagedLocalBgMedia() {
    const oldUrl = stagedLocalBgMedia.objectUrl;
    stagedLocalBgMedia = { type: 'none', objectUrl: null, fileName: '' };
    safeRevokeObjectUrl(oldUrl);
}

mediaTypeBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        const type = btn.dataset.mediaType;
        stagedBgMedia.type = type;
        if (type === 'none') {
            clearStagedLocalBgMedia();
            stagedBgMedia.url = '';
            if (bgMediaUrlInput) bgMediaUrlInput.value = '';
        }
        applyAppearanceToPreviews();
        if (isBgMediaDirty()) showToast('Staged in Preview — click Go Live to display');
    });
});

function stageBgMediaFromUrl() {
    const url = (bgMediaUrlInput?.value || '').trim();
    if (!url) {
        showToast('Enter an image or video URL first');
        return;
    }
    clearStagedLocalBgMedia();
    const isVideo = /\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(url);
    if (stagedBgMedia.type === 'none') {
        stagedBgMedia.type = isVideo ? 'video' : 'image';
    } else if (isVideo) {
        stagedBgMedia.type = 'video';
    }
    stagedBgMedia.url = url;
    applyAppearanceToPreviews();
    showToast(`Staged ${stagedBgMedia.type} in Preview — click Go Live!`);
}

if (applyBgMediaUrlBtn) applyBgMediaUrlBtn.addEventListener('click', stageBgMediaFromUrl);
if (bgMediaUrlInput) {
    bgMediaUrlInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            stageBgMediaFromUrl();
        }
    });
}

if (chooseBgMediaFileBtn && bgMediaFileInput) {
    chooseBgMediaFileBtn.addEventListener('click', () => bgMediaFileInput.click());
    bgMediaFileInput.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        clearStagedLocalBgMedia();
        const isVideo = file.type.startsWith('video/');
        const objectUrl = URL.createObjectURL(file);
        stagedLocalBgMedia = {
            type: isVideo ? 'video' : 'image',
            objectUrl,
            fileName: file.name
        };
        stagedBgMedia.type = stagedLocalBgMedia.type;
        stagedBgMedia.url = '';
        if (bgMediaUrlInput) bgMediaUrlInput.value = '';
        applyAppearanceToPreviews();
        showToast(`Local ${stagedLocalBgMedia.type} staged in Preview — click Go Live!`);
        bgMediaFileInput.value = '';
    });
}

if (clearBgMediaBtn) {
    clearBgMediaBtn.addEventListener('click', () => {
        clearStagedLocalBgMedia();
        stagedBgMedia.type = 'none';
        stagedBgMedia.url = '';
        if (bgMediaUrlInput) bgMediaUrlInput.value = '';
        applyAppearanceToPreviews();
        showToast('Background cleared in Preview — click Go Live to apply');
    });
}

if (bgDimSlider && bgDimValue) {
    bgDimSlider.addEventListener('input', () => {
        stagedBgMedia.dim = parseInt(bgDimSlider.value, 10) || 0;
        bgDimValue.textContent = `${stagedBgMedia.dim}%`;
        applyAppearanceToPreviews();
    });
}

if (bgBlurSlider && bgBlurValue) {
    bgBlurSlider.addEventListener('input', () => {
        stagedBgMedia.blur = parseInt(bgBlurSlider.value, 10) || 0;
        bgBlurValue.textContent = `${stagedBgMedia.blur}px`;
        applyAppearanceToPreviews();
    });
}

if (bgVideoLoop) {
    bgVideoLoop.addEventListener('change', () => {
        stagedBgMedia.loop = bgVideoLoop.checked;
        applyAppearanceToPreviews();
    });
}

if (bgVideoMute) {
    bgVideoMute.addEventListener('change', () => {
        stagedBgMedia.mute = bgVideoMute.checked;
        applyAppearanceToPreviews();
    });
}

if (bgHideDefaultText) {
    bgHideDefaultText.addEventListener('change', () => {
        stagedBgMedia.hideDefaultText = bgHideDefaultText.checked;
        applyAppearanceToPreviews();
        showToast(bgHideDefaultText.checked
            ? 'Default text hidden in Preview — click Go Live to apply'
            : 'Default text restored in Preview — click Go Live to apply');
    });
}

// ═══════════════════════════════════════════════
//  Settings Persistence & Sync
// ═══════════════════════════════════════════════
function applySettingsToNavbar(s) {
    const set = (id, val) => {
        const el = document.getElementById(id);
        if (!el || val === undefined) return;
        // Never yank focus / overwrite an input while the user is actively dragging or typing
        if (document.activeElement === el) return;
        el.value = val;
    };
    set('motionType',       s.motionType       || 'float-up');
    set('bgGradientStart',  s.bgGradientStart  || '#10172b');
    set('bgGradientEnd',    s.bgGradientEnd    || '#040711');
    set('textColor',        s.textColor        || '#ffffff');
    set('textAnimation',    s.textAnimation    || 'fade');
    set('defSub1',          s.defSub1          || 'தென்னிந்திய திருச்சபை');
    set('defSub2',          s.defSub2          || 'திருநெல்வேலி திருமண்டலம்');
    set('defMain',          s.defMain          || 'தூய யோவான் ஆலயம்');
    set('defLoc',           s.defLoc           || 'சாந்தபுரம்');

    if (s.useCustomTextColor !== undefined) {
        useCustomTextColor = Boolean(s.useCustomTextColor);
    }

    applyTextAlignmentToUI(s.textAlign || 'justify');

    // Sync event theme, preset & countdown state
    if (s.eventTheme !== undefined) eventState.eventTheme = s.eventTheme;
    if (s.activeTextPresetId !== undefined) eventState.activeTextPresetId = s.activeTextPresetId;
    if (s.countdownEnabled !== undefined) eventState.countdownEnabled = Boolean(s.countdownEnabled);
    if (s.countdownTargetMs) eventState.countdownTargetMs = Number(s.countdownTargetMs);
    if (s.countdownMode) eventState.countdownMode = s.countdownMode;
    if (s.countdownTitle !== undefined) eventState.countdownTitle = s.countdownTitle;
    if (s.countdownCompleteTitle !== undefined) eventState.countdownCompleteTitle = s.countdownCompleteTitle;
    if (s.countdownCompleteSub !== undefined) eventState.countdownCompleteSub = s.countdownCompleteSub;
    syncEventsUIToState();

    // Sync LIVE background media state from Firebase; only copy into staged if nothing un-pushed is staged
    const wasDirty = bgMediaInitialized && isBgMediaDirty();
    if (!liveLocalBgMedia.objectUrl) {
        liveBgMedia.type = s.bgMediaType || 'none';
        liveBgMedia.url = s.bgMediaUrl || '';
    }
    if (s.bgMediaDim !== undefined) liveBgMedia.dim = Number(s.bgMediaDim);
    if (s.bgMediaBlur !== undefined) liveBgMedia.blur = Number(s.bgMediaBlur);
    if (s.bgVideoLoop !== undefined) liveBgMedia.loop = Boolean(s.bgVideoLoop);
    if (s.bgVideoMute !== undefined) liveBgMedia.mute = Boolean(s.bgVideoMute);
    if (s.hideDefaultText !== undefined) liveBgMedia.hideDefaultText = Boolean(s.hideDefaultText);

    if (!wasDirty) {
        stagedBgMedia = { ...liveBgMedia };
        if (bgMediaUrlInput && document.activeElement !== bgMediaUrlInput && !stagedLocalBgMedia.objectUrl) {
            bgMediaUrlInput.value = stagedBgMedia.url;
        }
        if (bgDimSlider) bgDimSlider.value = String(stagedBgMedia.dim);
        if (bgDimValue) bgDimValue.textContent = `${stagedBgMedia.dim}%`;
        if (bgBlurSlider) bgBlurSlider.value = String(stagedBgMedia.blur);
        if (bgBlurValue) bgBlurValue.textContent = `${stagedBgMedia.blur}px`;
        if (bgVideoLoop) bgVideoLoop.checked = stagedBgMedia.loop;
        if (bgVideoMute) bgVideoMute.checked = stagedBgMedia.mute;
        if (bgHideDefaultText) bgHideDefaultText.checked = stagedBgMedia.hideDefaultText;
    }
    bgMediaInitialized = true;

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

    applyAppearanceToPreviews();
}

function loadSettings() {
    const saved = localStorage.getItem('church_projector_settings');
    if (!saved) {
        applyAppearanceToPreviews();
        return;
    }
    const s = JSON.parse(saved);
    applySettingsToNavbar(s);
    sendCommand('update_settings', s);
}

function gatherSettings() {
    const get = id => document.getElementById(id)?.value || '';
    return {
        motionType:      get('motionType'),
        bgGradientStart: get('bgGradientStart'),
        bgGradientEnd:   get('bgGradientEnd'),
        textColor:       get('textColor'),
        useCustomTextColor: Boolean(useCustomTextColor),
        textAnimation:   get('textAnimation'),
        textAlign:       get('textAlign') || 'justify',
        defSub1:         get('defSub1'),
        defSub2:         get('defSub2'),
        defMain:         get('defMain'),
        defLoc:          get('defLoc'),
        fontSize:        currentFontSize + 'vw',
        bgMediaType:     liveLocalBgMedia.objectUrl ? 'none' : liveBgMedia.type,
        bgMediaUrl:      liveLocalBgMedia.objectUrl ? '' : liveBgMedia.url,
        bgMediaDim:      liveBgMedia.dim,
        bgMediaBlur:     liveBgMedia.blur,
        bgVideoLoop:     liveBgMedia.loop,
        bgVideoMute:     liveBgMedia.mute,
        hideDefaultText: Boolean(liveBgMedia.hideDefaultText),
        eventTheme:             eventState.eventTheme || 'none',
        activeTextPresetId:     eventState.activeTextPresetId || 'regular',
        countdownEnabled:       Boolean(eventState.countdownEnabled),
        countdownTargetMs:      eventState.countdownTargetMs || getDefaultNewYearTargetMs(),
        countdownMode:          eventState.countdownMode || 'corner',
        countdownTitle:         eventState.countdownTitle || '',
        countdownCompleteTitle: eventState.countdownCompleteTitle || '',
        countdownCompleteSub:   eventState.countdownCompleteSub || ''
    };
}

let lastSettingsBroadcastTs = 0;

function pushSettingsDirect() {
    const settings = gatherSettings();
    const ts = Math.max(Date.now(), lastSentCommandTs + 1);
    lastSentCommandTs = ts;
    lastSettingsBroadcastTs = ts;
    localStorage.setItem('church_projector_settings', JSON.stringify(settings));
    broadcastLiveSync({ action: 'update_settings', settings, timestamp: ts });
    return settings;
}

function debouncedSaveSettings(delay = 140) {
    if (saveSettingsTimer) clearTimeout(saveSettingsTimer);
    saveSettingsTimer = setTimeout(() => {
        saveSettingsTimer = null;
        saveSettings(true);
    }, delay);
}

function saveSettings(silent = false) {
    if (saveSettingsTimer) {
        clearTimeout(saveSettingsTimer);
        saveSettingsTimer = null;
    }
    const settings = pushSettingsDirect();
    lastSettingsLocalSaveAt = Date.now();
    db.ref('projectorSettings').set(settings);
    db.ref('projectorCommand').set({
        action: 'update_settings',
        ...settings,
        timestamp: lastSettingsBroadcastTs
    }).then(() => setSyncStatus('Synced', true)).catch(error => {
        console.error("Firebase update failed:", error);
        setSyncStatus('Offline', false);
    });
    syncStateToFirebase();

    if (!silent) showToast('Settings saved and applied!');
}

saveSettingsBtn.addEventListener('click', () => saveSettings(false));

// ═══════════════════════════════════════════════
//  Tamil Christian Song Lyrics Database (1,129 songs, Apache 2.0)
//  Source: mcruncher/worshipsongs-db-dev → tamil_songs.json
// ═══════════════════════════════════════════════
const lyricsSearchInput   = document.getElementById('lyricsSearchInput');
const lyricsSearchBtn     = document.getElementById('lyricsSearchBtn');
const lyricsSearchResults = document.getElementById('lyricsSearchResults');
const lyricsDisplayMode   = document.getElementById('lyricsDisplayMode');
const lyricsBookFilter    = document.getElementById('lyricsBookFilter');
const lyricsStatusPill    = document.getElementById('lyricsStatusPill');

const searchOnlineModal    = document.getElementById('searchOnlineModal');
const closeSearchOnlineBtn = document.getElementById('closeSearchOnlineBtn');
const onlineSearchInput    = document.getElementById('onlineSearchInput');
const doOnlineSearchBtn    = document.getElementById('doOnlineSearchBtn');
const onlineSearchResults  = document.getElementById('onlineSearchResults');

let tamilSongsDB = null;
let tamilSongsLoadPromise = null;
let lyricsSearchTimer = null;
let lastLoadedDbSong = null;

async function ensureTamilSongsLoaded() {
    if (tamilSongsDB) return tamilSongsDB;
    if (tamilSongsLoadPromise) return tamilSongsLoadPromise;

    tamilSongsLoadPromise = (async () => {
        if (lyricsSearchResults && !lyricsSearchResults.dataset.loaded) {
            lyricsSearchResults.innerHTML = '<div class="lyrics-status-box">Loading 1,129 Tamil worship songs...</div>';
        }
        try {
            const res = await fetch('tamil_songs.json');
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            if (!Array.isArray(data)) throw new Error('Invalid songs database');
            tamilSongsDB = data;
            if (lyricsStatusPill) {
                lyricsStatusPill.textContent = `${data.length.toLocaleString()} Live`;
            }
            populateLyricsSongbooks(data);
            return data;
        } catch (err) {
            console.error('Failed to load tamil_songs.json:', err);
            tamilSongsLoadPromise = null;
            if (lyricsSearchResults) {
                lyricsSearchResults.innerHTML = `
                    <div class="lyrics-status-box lyrics-status-box--error">
                        Could not load tamil_songs.json (${escapeHtml(err.message)}).
                        <div style="margin-top:8px;">
                            <button type="button" class="tool-secondary-btn" onclick="openManualLyricsFallback()">Paste Lyrics Manually</button>
                        </div>
                    </div>`;
            }
            return null;
        }
    })();

    return tamilSongsLoadPromise;
}

function populateLyricsSongbooks(songs) {
    if (!lyricsBookFilter) return;
    const counts = new Map();
    songs.forEach(s => {
        const b = s.book || 'Other Tamil Songs';
        counts.set(b, (counts.get(b) || 0) + 1);
    });
    const prev = lyricsBookFilter.value;
    lyricsBookFilter.innerHTML = `<option value="">All Songbooks (${songs.length})</option>`;
    [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .forEach(([name, count]) => {
            const opt = document.createElement('option');
            opt.value = name;
            opt.textContent = `${name} (${count})`;
            lyricsBookFilter.appendChild(opt);
        });
    if ([...counts.keys()].includes(prev)) lyricsBookFilter.value = prev;
}

function buildSongSlides(song, mode) {
    const taSlides = song.slides || [];
    const roSlides = song.roman || [];
    if (mode === 'roman') {
        return roSlides.length > 0 ? roSlides : taSlides;
    }
    if (mode === 'both' && roSlides.length > 0) {
        const len = Math.max(taSlides.length, roSlides.length);
        const combined = [];
        for (let i = 0; i < len; i++) {
            const ta = taSlides[i] || '';
            const ro = roSlides[i] || '';
            if (ta && ro) combined.push(`${ta}\n\n${ro}`);
            else combined.push(ta || ro);
        }
        return combined;
    }
    return taSlides;
}

function filterTamilSongs(query, bookFilter = '') {
    if (!tamilSongsDB) return { items: [], total: 0 };
    const q = (query || '').trim().toLowerCase();

    const matches = [];
    for (let i = 0; i < tamilSongsDB.length; i++) {
        const song = tamilSongsDB[i];
        const songBook = song.book || 'Other Tamil Songs';
        if (bookFilter && songBook !== bookFilter) continue;

        if (!q) {
            matches.push({ song, score: 0 });
            continue;
        }

        const taTitle = (song.ta || '').toLowerCase();
        const enTitle = (song.en || '').toLowerCase();
        const author = (song.author || '').toLowerCase();

        if (taTitle.startsWith(q) || enTitle.startsWith(q)) {
            matches.push({ song, score: 3 });
        } else if (taTitle.includes(q) || enTitle.includes(q) || author.includes(q) || songBook.toLowerCase().includes(q)) {
            matches.push({ song, score: 2 });
        } else if ((song.slides && song.slides.some(s => s.toLowerCase().includes(q))) ||
                   (song.roman && song.roman.some(s => s.toLowerCase().includes(q)))) {
            matches.push({ song, score: 1 });
        }
    }

    if (q) matches.sort((a, b) => b.score - a.score);
    return {
        items: matches.slice(0, 60).map(m => m.song),
        total: matches.length
    };
}

function renderSongResultCards(resultsEl, items, total, query, onSelectSong) {
    if (!resultsEl) return;
    resultsEl.dataset.loaded = 'true';
    resultsEl.innerHTML = '';

    if (total === 0) {
        resultsEl.innerHTML = `
            <div class="lyrics-status-box">
                No Tamil songs matched "${escapeHtml(query)}".
                <div style="margin-top:8px;">
                    <button type="button" class="tool-secondary-btn" onclick="openManualLyricsFallback()">Paste Lyrics Manually</button>
                </div>
            </div>`;
        return;
    }

    const header = document.createElement('div');
    header.className = 'bible-results-toolbar';
    header.innerHTML = `<span class="bible-results-count">${total.toLocaleString()} song${total === 1 ? '' : 's'}${total > 60 ? ' (showing top 60)' : ''}</span>`;
    resultsEl.appendChild(header);

    items.forEach(song => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'lyrics-result-item';
        const slideCount = (song.slides || []).length;
        btn.innerHTML = `
            <span class="lyrics-result-title">${escapeHtml(song.ta)}</span>
            ${song.en ? `<span class="lyrics-result-en">${escapeHtml(song.en)}</span>` : ''}
            <span class="lyrics-result-meta">
                ${song.book ? `<span class="lyrics-book-badge">${escapeHtml(song.book)}</span>` : ''}
                <span class="lyrics-slides-count">${slideCount} slide${slideCount === 1 ? '' : 's'}${song.author ? ` · ${escapeHtml(song.author)}` : ''}</span>
            </span>
        `;
        btn.onclick = () => onSelectSong(song, false);
        btn.ondblclick = () => onSelectSong(song, true);
        resultsEl.appendChild(btn);
    });
}

function loadSongOntoStage(song, pushLive = false) {
    lastLoadedDbSong = song;
    const mode = lyricsDisplayMode?.value || 'ta';
    const slides = buildSongSlides(song, mode);
    if (!slides.length) {
        showToast('No readable lyrics found for this song');
        return;
    }
    loadTempPresentation(song.ta, slides, 'lyrics', '');
    presentSlide(0, slides[0], '');
    if (pushLive) {
        goLive();
    } else {
        showToast(`Loaded "${song.ta}" (${slides.length} slides) — click Go Live or double-click a slide`);
    }
}

async function renderSidebarLyricsSearch() {
    const dbReady = await ensureTamilSongsLoaded();
    if (!dbReady || !lyricsSearchResults) return;
    const query = lyricsSearchInput?.value || '';
    const book = lyricsBookFilter?.value || '';
    const { items, total } = filterTamilSongs(query, book);
    renderSongResultCards(lyricsSearchResults, items, total, query, (song, pushLive) => {
        loadSongOntoStage(song, pushLive);
    });
}

function openManualLyricsFallback() {
    const prefillTitle = (!searchOnlineModal.classList.contains('hidden') && onlineSearchInput?.value.trim())
        ? onlineSearchInput.value.trim()
        : (lyricsSearchInput?.value.trim() || '');
    searchOnlineModal.classList.add('hidden');
    openModal();
    if (prefillTitle) customTitleInput.value = prefillTitle;
}
window.openManualLyricsFallback = openManualLyricsFallback;

if (lyricsSearchBtn) lyricsSearchBtn.addEventListener('click', renderSidebarLyricsSearch);
if (lyricsSearchInput) {
    lyricsSearchInput.addEventListener('input', () => {
        if (lyricsSearchTimer) clearTimeout(lyricsSearchTimer);
        lyricsSearchTimer = setTimeout(renderSidebarLyricsSearch, 80);
    });
    lyricsSearchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            renderSidebarLyricsSearch();
        }
    });
}
if (lyricsBookFilter) lyricsBookFilter.addEventListener('change', renderSidebarLyricsSearch);
if (lyricsDisplayMode) {
    lyricsDisplayMode.addEventListener('change', () => {
        if (tempPresentation && tempPresentation.source === 'lyrics' && lastLoadedDbSong) {
            const slides = buildSongSlides(lastLoadedDbSong, lyricsDisplayMode.value);
            if (slides.length) {
                loadTempPresentation(lastLoadedDbSong.ta, slides, 'lyrics', '');
                presentSlide(0, slides[0], '');
            }
        }
        showToast(`Lyrics mode: ${lyricsDisplayMode.options[lyricsDisplayMode.selectedIndex].text}`);
    });
}

window.openSaveCurrentTemp = () => {
    if (!tempPresentation) return;
    openModal();
    customTitleInput.value = tempPresentation.title;
    customContentInput.value = tempPresentation.slides.join('\n\n');
};

// Expanded Search Modal (uses the same instant 1,129 Tamil songs DB)
async function renderModalLyricsSearch() {
    const dbReady = await ensureTamilSongsLoaded();
    if (!dbReady || !onlineSearchResults) return;
    const query = onlineSearchInput?.value || '';
    const { items, total } = filterTamilSongs(query, '');
    renderSongResultCards(onlineSearchResults, items, total, query, (song, pushLive) => {
        searchOnlineModal.classList.add('hidden');
        loadSongOntoStage(song, pushLive);
    });
}

if (searchOnlineBtn) {
    searchOnlineBtn.addEventListener('click', () => {
        onlineSearchInput.value = lyricsSearchInput?.value || '';
        searchOnlineModal.classList.remove('hidden');
        renderModalLyricsSearch();
        setTimeout(() => onlineSearchInput.focus(), 50);
    });
}

closeSearchOnlineBtn.addEventListener('click', () => searchOnlineModal.classList.add('hidden'));
searchOnlineModal.addEventListener('click', (e) => { if (e.target === searchOnlineModal) searchOnlineModal.classList.add('hidden'); });

doOnlineSearchBtn.addEventListener('click', renderModalLyricsSearch);
onlineSearchInput.addEventListener('input', () => {
    if (lyricsSearchTimer) clearTimeout(lyricsSearchTimer);
    lyricsSearchTimer = setTimeout(renderModalLyricsSearch, 80);
});
onlineSearchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        e.preventDefault();
        renderModalLyricsSearch();
    }
});

// ═══════════════════════════════════════════════
//  About View Modal Overlay Toggle
// ═══════════════════════════════════════════════
const navLogoBtn = document.getElementById('navLogoBtn');
const aboutView = document.getElementById('about-view');
const closeAboutBtn = document.getElementById('closeAboutBtn');

if (navLogoBtn && aboutView) {
    navLogoBtn.addEventListener('click', (e) => {
        e.preventDefault();
        aboutView.classList.remove('hidden');
    });
}
if (closeAboutBtn && aboutView) {
    closeAboutBtn.addEventListener('click', (e) => {
        e.preventDefault();
        aboutView.classList.add('hidden');
    });
}

// ═══════════════════════════════════════════════
//  Keyboard Shortcuts
// ═══════════════════════════════════════════════
document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        nextSlideBtn.click();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        prevSlideBtn.click();
    } else if (e.key === 'Escape') {
        closeModal();
        closeFolderModal();
        closeEditSlideModal();
        searchOnlineModal.classList.add('hidden');
        closeAllNavPopups();
        if (shortcutsPopover) shortcutsPopover.classList.add('hidden');
        if (aboutView) aboutView.classList.add('hidden');
    }
});

// ═══════════════════════════════════════════════
//  Admin Authentication & Device Management
// ═══════════════════════════════════════════════
function getDeviceId() {
    let id = localStorage.getItem('cue_device_id');
    if (!id) {
        id = 'dev_' + Math.random().toString(36).substring(2, 15) + '_' + Date.now();
        localStorage.setItem('cue_device_id', id);
    }
    return id;
}

function getDeviceName() {
    const ua = navigator.userAgent;
    let os = "Unknown OS";
    let browser = "Unknown Browser";

    if (ua.indexOf("Win") !== -1) os = "Windows";
    else if (ua.indexOf("Mac") !== -1) os = "macOS";
    else if (ua.indexOf("X11") !== -1) os = "Linux";
    else if (ua.indexOf("Linux") !== -1) os = "Linux";
    else if (ua.indexOf("Android") !== -1) os = "Android";
    else if (ua.indexOf("iPhone") !== -1 || ua.indexOf("iPad") !== -1) os = "iOS";

    if (ua.indexOf("Chrome") !== -1) browser = "Chrome";
    else if (ua.indexOf("Safari") !== -1 && ua.indexOf("Chrome") === -1) browser = "Safari";
    else if (ua.indexOf("Firefox") !== -1) browser = "Firefox";
    else if (ua.indexOf("MSIE") !== -1 || !!document.documentMode) browser = "IE";
    else if (ua.indexOf("Edge") !== -1) browser = "Edge";

    return `${browser} on ${os}`;
}

function isLoggedIn() {
    return localStorage.getItem('cue_admin_logged_in') === 'true';
}

function checkAuth() {
    const loginOverlay = document.getElementById('loginOverlay');
    if (!isLoggedIn()) {
        loginOverlay.classList.remove('hidden');
        setupLoginHandlers();
    } else {
        const deviceId = getDeviceId();
        db.ref(`admin_devices/${deviceId}`).once('value').then(snapshot => {
            if (snapshot.exists()) {
                onAuthSuccess();
            } else {
                localStorage.removeItem('cue_admin_logged_in');
                loginOverlay.classList.remove('hidden');
                setupLoginHandlers();
                showToast('Session expired or revoked.');
            }
        }).catch(err => {
            console.error("Auth verify failed, fallback to local:", err);
            onAuthSuccess();
        });
    }
}

function setupLoginHandlers() {
    const loginForm = document.getElementById('loginForm');
    const loginUsernameInput = document.getElementById('loginUsername');
    const loginPasswordInput = document.getElementById('loginPassword');
    const loginErrorMsg = document.getElementById('loginErrorMsg');

    if (!loginForm) return;

    loginForm.onsubmit = (e) => {
        e.preventDefault();
        const username = loginUsernameInput.value.trim();
        const password = loginPasswordInput.value.trim();

        if (username === 'admin' && password === 'stjohns') {
            loginErrorMsg.classList.add('hidden');
            localStorage.setItem('cue_admin_logged_in', 'true');
            onAuthSuccess();
        } else {
            loginErrorMsg.classList.remove('hidden');
            loginPasswordInput.value = '';
            loginPasswordInput.focus();
        }
    };
}

let authInitialized = false;
function onAuthSuccess() {
    const loginOverlay = document.getElementById('loginOverlay');
    if (loginOverlay) loginOverlay.classList.add('hidden');

    const deviceId = getDeviceId();
    const deviceName = getDeviceName();

    const deviceRef = db.ref(`admin_devices/${deviceId}`);
    deviceRef.update({
        id: deviceId,
        name: deviceName,
        loginTime: Date.now(),
        lastActive: Date.now(),
        online: true
    }).then(() => {
        deviceRef.child('online').onDisconnect().set(false);
        deviceRef.child('lastActive').onDisconnect().set(Date.now());
    });

    if (!window.activeInterval) {
        window.activeInterval = setInterval(() => {
            if (isLoggedIn()) {
                db.ref(`admin_devices/${deviceId}`).update({
                    lastActive: Date.now(),
                    online: true
                });
            }
        }, 20000);
    }

    deviceRef.on('value', (snapshot) => {
        if (isLoggedIn() && !snapshot.exists()) {
            logoutCurrentDevice(false);
            showToast('Your session has been revoked from another device.');
        }
    });

    db.ref('admin_devices').on('value', (snapshot) => {
        updateDevicesUI(snapshot.val());
    });

    if (!authInitialized) {
        authInitialized = true;
        loadStaticData();
        loadSettings();
        setupDevicesDropdownHandlers();
    }
}

function logoutCurrentDevice(notifyDb = true) {
    const deviceId = getDeviceId();

    if (notifyDb) {
        db.ref(`admin_devices/${deviceId}`).remove().catch(err => console.error(err));
    }

    db.ref(`admin_devices/${deviceId}`).off();
    db.ref('admin_devices').off();
    if (window.activeInterval) {
        clearInterval(window.activeInterval);
        window.activeInterval = null;
    }

    localStorage.removeItem('cue_admin_logged_in');
    authInitialized = false;

    db.ref('church_app_state').off();
    resetControlPanel();

    const loginOverlay = document.getElementById('loginOverlay');
    if (loginOverlay) {
        loginOverlay.classList.remove('hidden');
        setupLoginHandlers();
        document.getElementById('loginUsername').value = '';
        document.getElementById('loginPassword').value = '';
        document.getElementById('loginErrorMsg').classList.add('hidden');
    }
}

function logoutDevice(targetDeviceId) {
    if (targetDeviceId === getDeviceId()) {
        logoutCurrentDevice();
    } else {
        db.ref(`admin_devices/${targetDeviceId}`).remove().then(() => {
            showToast('Device logged out successfully.');
        }).catch(err => {
            console.error(err);
            showToast('Failed to log out device.');
        });
    }
}

function logoutOtherDevices() {
    const currentId = getDeviceId();
    db.ref('admin_devices').once('value').then(snapshot => {
        const devices = snapshot.val();
        if (!devices) return;

        let count = 0;
        Object.keys(devices).forEach(id => {
            if (id !== currentId) {
                db.ref(`admin_devices/${id}`).remove();
                count++;
            }
        });

        if (count > 0) showToast(`Logged out ${count} other device(s).`);
        else showToast('No other devices to log out.');
    });
}

function updateDevicesUI(devices) {
    const deviceList = document.getElementById('deviceList');
    const deviceCountLabel = document.getElementById('deviceCountLabel');
    const logoutOthersBtn = document.getElementById('logoutOthersBtn');
    const currentId = getDeviceId();

    if (!deviceList) return;
    deviceList.innerHTML = '';

    if (!devices) {
        deviceCountLabel.textContent = '1 Device';
        return;
    }

    const deviceArr = Object.values(devices);
    deviceArr.sort((a, b) => {
        if (a.id === currentId) return -1;
        if (b.id === currentId) return 1;
        if (a.online && !b.online) return -1;
        if (!a.online && b.online) return 1;
        return b.lastActive - a.lastActive;
    });

    let onlineCount = 0;
    let otherCount = 0;

    deviceArr.forEach(dev => {
        if (dev.online) onlineCount++;
        if (dev.id !== currentId) otherCount++;

        const isCurrent = dev.id === currentId;
        const item = document.createElement('div');
        item.className = `device-item ${isCurrent ? 'current-device' : ''}`;

        const isMobile = /Android|iPhone|iPad|iOS/i.test(dev.name);
        const iconHtml = isMobile
            ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="2" width="14" height="20" rx="2"></rect><line x1="12" y1="18" x2="12" y2="18.01"></line></svg>`
            : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2"></rect><line x1="8" y1="21" x2="16" y2="21"></line><line x1="12" y1="17" x2="12" y2="21"></line></svg>`;

        const statusText = isCurrent
            ? 'This device'
            : (dev.online ? 'Active now' : getRelativeTime(dev.lastActive));

        item.innerHTML = `
            <div class="device-item-info">
                <div class="device-item-icon">${iconHtml}</div>
                <div class="device-item-details">
                    <span class="device-item-name" title="${escapeHtml(dev.name)}">${escapeHtml(dev.name)}</span>
                    <span class="device-item-status">
                        <span class="device-item-status-dot ${dev.online ? 'online' : 'offline'}"></span>
                        ${statusText}
                    </span>
                </div>
            </div>
            ${!isCurrent ? `
                <button class="device-logout-btn" title="Log out this device" onclick="logoutDevice('${escapeHtml(dev.id)}')">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                        <polyline points="16 17 21 12 16 7"></polyline>
                        <line x1="21" y1="12" x2="9" y2="12"></line>
                    </svg>
                </button>
            ` : ''}
        `;
        deviceList.appendChild(item);
    });

    deviceCountLabel.textContent = `${onlineCount} Device${onlineCount > 1 ? 's' : ''} Online`;
    if (logoutOthersBtn) logoutOthersBtn.style.display = otherCount > 0 ? 'block' : 'none';
}

function getRelativeTime(timestamp) {
    if (!timestamp) return 'Offline';
    const diff = Date.now() - timestamp;
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'Offline (just now)';
    if (mins < 60) return `Offline ${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `Offline ${hrs}h ago`;
    return `Offline`;
}

function setupDevicesDropdownHandlers() {
    const deviceMenuBtn = document.getElementById('deviceMenuBtn');
    const deviceDropdown = document.getElementById('deviceDropdown');
    const logoutOthersBtn = document.getElementById('logoutOthersBtn');
    const logoutSelfBtn = document.getElementById('logoutSelfBtn');

    if (!deviceMenuBtn || !deviceDropdown) return;

    deviceMenuBtn.onclick = (e) => {
        e.stopPropagation();
        deviceDropdown.classList.toggle('hidden');
        deviceMenuBtn.classList.toggle('active');
    };

    if (logoutOthersBtn) {
        logoutOthersBtn.onclick = (e) => {
            e.stopPropagation();
            if (confirm('Are you sure you want to log out all other devices?')) {
                logoutOtherDevices();
                deviceDropdown.classList.add('hidden');
                deviceMenuBtn.classList.remove('active');
            }
        };
    }

    if (logoutSelfBtn) {
        logoutSelfBtn.onclick = (e) => {
            e.stopPropagation();
            if (confirm('Are you sure you want to log out?')) {
                logoutCurrentDevice();
            }
        };
    }

    document.addEventListener('click', (e) => {
        if (!e.target.closest('#deviceMenuWrap')) {
            deviceDropdown.classList.add('hidden');
            deviceMenuBtn.classList.remove('active');
        }
    });
}

// Expose global handlers for inline onclick
window.logoutDevice = logoutDevice;
window.logoutOtherDevices = logoutOtherDevices;
window.logoutCurrentDevice = logoutCurrentDevice;
window.openFolderEditModal = openFolderEditModal;
window.deleteFolder = deleteFolder;

// ═══════════════════════════════════════════════
//  Events, Countdown & Default Screen Text Presets
// ═══════════════════════════════════════════════
const BUILT_IN_TEXT_PRESETS = [
    {
        id: 'regular',
        name: 'Regular',
        isDefault: true,
        theme: 'none',
        defSub1: 'தென்னிந்திய திருச்சபை',
        defSub2: 'திருநெல்வேலி திருமண்டலம்',
        defMain: 'தூய யோவான் ஆலயம்',
        defLoc: 'சாந்தபுரம்'
    },
    {
        id: 'christmas',
        name: 'Christmas',
        isDefault: true,
        theme: 'christmas',
        defSub1: 'இயேசு கிறிஸ்து பிறப்பு பெருவிழா',
        defSub2: 'உன்னதத்திலே தேவனுக்கு மகிமையும் பூமியிலே சமாதானமும்',
        defMain: 'கிறிஸ்துமஸ் நல்வாழ்த்துக்கள்',
        defLoc: 'தூய யோவான் ஆலயம் • சாந்தபுரம்'
    },
    {
        id: 'newyear',
        name: 'New Year',
        isDefault: true,
        theme: 'newyear',
        defSub1: 'புத்தாண்டு நன்றி ஆராதனை • 2027',
        defSub2: 'கர்த்தர் உன்னை ஆசீர்வதித்து காக்கக்கடவர்',
        defMain: 'இனிய புத்தாண்டு நல்வாழ்த்துக்கள்',
        defLoc: 'தூய யோவான் ஆலயம் • சாந்தபுரம்'
    }
];

let customTextPresets = JSON.parse(localStorage.getItem('cue_custom_text_presets') || '[]');

function getDefaultNewYearTargetMs() {
    const nextYear = new Date().getFullYear() + 1;
    return new Date(nextYear, 0, 1, 0, 0, 0).getTime();
}

function getDefaultChristmasTargetMs() {
    const now = new Date();
    const yr = (now.getMonth() === 11 && now.getDate() > 25) ? now.getFullYear() + 1 : now.getFullYear();
    return new Date(yr, 11, 25, 0, 0, 0).getTime();
}

let eventState = {
    eventTheme: 'none',
    activeTextPresetId: 'regular',
    countdownEnabled: false,
    countdownTargetMs: getDefaultNewYearTargetMs(),
    countdownMode: 'corner',
    countdownTitle: 'புத்தாண்டு வரவேற்பு • Countdown to 2027',
    countdownCompleteTitle: 'இனிய புத்தாண்டு நல்வாழ்த்துக்கள்!',
    countdownCompleteSub: '2027 • தூய யோவான் ஆலயம்'
};

function getAllTextPresets() {
    return [...BUILT_IN_TEXT_PRESETS, ...customTextPresets];
}

function toDatetimeLocalValue(ms) {
    const d = new Date(ms);
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatCountdownParts(remainingMs) {
    const clamped = Math.max(0, remainingMs);
    const totalSec = Math.floor(clamped / 1000);
    const days = Math.floor(totalSec / 86400);
    const hrs = Math.floor((totalSec % 86400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const pad = n => String(n).padStart(2, '0');
    return { days, hrs, mins, secs, pad, totalSec };
}

function getCountdownShortDisplay() {
    const rem = (eventState.countdownTargetMs || getDefaultNewYearTargetMs()) - Date.now();
    if (rem <= 0) return '🎉 LIVE!';
    const { days, hrs, mins, secs, pad } = formatCountdownParts(rem);
    if (days > 0) return `${days}d ${pad(hrs)}h ${pad(mins)}m ${pad(secs)}s`;
    if (hrs > 0) return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
    return `${pad(mins)}:${pad(secs)}`;
}

const defaultTextPresetList  = document.getElementById('defaultTextPresetList');
const activePresetBadge      = document.getElementById('activePresetBadge');
const eventThemeSelect       = document.getElementById('eventThemeSelect');
const eventThemeDot          = document.getElementById('eventThemeDot');
const newPresetNameInput     = document.getElementById('newPresetNameInput');
const saveTextPresetBtn      = document.getElementById('saveTextPresetBtn');

const headerCountdownPill    = document.getElementById('headerCountdownPill');
const headerCountdownText    = document.getElementById('headerCountdownText');
const countdownStatusPill    = document.getElementById('countdownStatusPill');
const portalCountdownCard    = document.getElementById('portalCountdownCard');
const portalCountdownTitlePreview = document.getElementById('portalCountdownTitlePreview');
const portalCountdownReadout = document.getElementById('portalCountdownReadout');
const portalCountdownHint    = document.getElementById('portalCountdownHint');
const countdownTargetInput   = document.getElementById('countdownTargetInput');
const countdownTitleInput    = document.getElementById('countdownTitleInput');
const countdownCompleteTitle = document.getElementById('countdownCompleteTitle');
const countdownCompleteSub   = document.getElementById('countdownCompleteSub');
const toggleCountdownBtn     = document.getElementById('toggleCountdownBtn');
const resetCountdownBtn      = document.getElementById('resetCountdownBtn');
const eventsActiveDot        = document.getElementById('eventsActiveDot');

function renderDefaultTextPresets() {
    if (!defaultTextPresetList) return;
    defaultTextPresetList.innerHTML = '';

    getAllTextPresets().forEach(preset => {
        const wrap = document.createElement('div');
        const isActive = eventState.activeTextPresetId === preset.id;
        wrap.className = `preset-chip-wrap ${preset.theme === 'christmas' ? 'preset-chip-wrap--christmas' : ''} ${preset.theme === 'newyear' ? 'preset-chip-wrap--newyear' : ''} ${isActive ? 'active' : ''}`;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'preset-chip-btn';
        btn.textContent = preset.name;
        btn.title = preset.defMain || preset.name;
        btn.addEventListener('click', () => applyTextPreset(preset.id));
        wrap.appendChild(btn);

        if (!preset.isDefault) {
            const del = document.createElement('button');
            del.type = 'button';
            del.className = 'preset-chip-delete';
            del.innerHTML = '&times;';
            del.title = `Delete "${preset.name}"`;
            del.addEventListener('click', (e) => {
                e.stopPropagation();
                deleteCustomTextPreset(preset.id);
            });
            wrap.appendChild(del);
        }

        defaultTextPresetList.appendChild(wrap);
    });
}

function applyTextPreset(presetId) {
    const preset = getAllTextPresets().find(p => p.id === presetId);
    if (!preset) return;

    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val ?? ''; };
    setVal('defSub1', preset.defSub1);
    setVal('defSub2', preset.defSub2);
    setVal('defMain', preset.defMain);
    setVal('defLoc', preset.defLoc);

    eventState.activeTextPresetId = preset.id;
    eventState.eventTheme = preset.theme || 'none';
    // Reset custom color override so Christmas / New Year shimmer theme displays properly
    useCustomTextColor = false;
    if (eventThemeSelect) eventThemeSelect.value = eventState.eventTheme;

    syncEventsUIToState();
    saveSettings(false);

    if (preset.theme === 'newyear') {
        sendCommand('trigger_fx', { fx: 'fireworks' });
    } else if (preset.theme === 'christmas') {
        sendCommand('trigger_fx', { fx: 'christmas_glow' });
    } else if (preset.theme === 'special') {
        sendCommand('trigger_fx', { fx: 'sparkles' });
    }
    showToast(`Applied "${preset.name}" screen preset`);
}

function saveCustomTextPreset() {
    const name = (newPresetNameInput?.value || '').trim();
    if (!name) {
        showToast('Enter a name for the preset first');
        newPresetNameInput?.focus();
        return;
    }

    const getVal = id => document.getElementById(id)?.value || '';
    const newPreset = {
        id: 'preset_' + Date.now(),
        name,
        isDefault: false,
        theme: eventThemeSelect?.value || eventState.eventTheme || 'none',
        defSub1: getVal('defSub1'),
        defSub2: getVal('defSub2'),
        defMain: getVal('defMain'),
        defLoc: getVal('defLoc')
    };

    customTextPresets.push(newPreset);
    localStorage.setItem('cue_custom_text_presets', JSON.stringify(customTextPresets));
    eventState.activeTextPresetId = newPreset.id;
    if (newPresetNameInput) newPresetNameInput.value = '';
    syncEventsUIToState();
    syncStateToFirebase();
    showToast(`Saved "${name}" preset!`);
}

function deleteCustomTextPreset(presetId) {
    if (!confirm('Delete this custom text preset?')) return;
    customTextPresets = customTextPresets.filter(p => p.id !== presetId);
    localStorage.setItem('cue_custom_text_presets', JSON.stringify(customTextPresets));
    if (eventState.activeTextPresetId === presetId) {
        eventState.activeTextPresetId = 'regular';
    }
    renderDefaultTextPresets();
    syncEventsUIToState();
    syncStateToFirebase();
    showToast('Preset deleted');
}

function syncEventsUIToState() {
    const activePreset = getAllTextPresets().find(p => p.id === eventState.activeTextPresetId);
    if (activePresetBadge) {
        activePresetBadge.textContent = activePreset ? activePreset.name : 'Custom';
    }
    if (eventThemeSelect && document.activeElement !== eventThemeSelect) {
        eventThemeSelect.value = eventState.eventTheme || 'none';
    }
    if (eventThemeDot) {
        eventThemeDot.classList.toggle('hidden', !eventState.eventTheme || eventState.eventTheme === 'none');
    }

    if (countdownTargetInput && document.activeElement !== countdownTargetInput) {
        countdownTargetInput.value = toDatetimeLocalValue(eventState.countdownTargetMs || getDefaultNewYearTargetMs());
    }
    if (countdownTitleInput && document.activeElement !== countdownTitleInput) {
        countdownTitleInput.value = eventState.countdownTitle;
    }
    if (countdownCompleteTitle && document.activeElement !== countdownCompleteTitle) {
        countdownCompleteTitle.value = eventState.countdownCompleteTitle;
    }
    if (countdownCompleteSub && document.activeElement !== countdownCompleteSub) {
        countdownCompleteSub.value = eventState.countdownCompleteSub;
    }

    document.querySelectorAll('.countdown-mode-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.cdMode === eventState.countdownMode);
    });

    if (countdownStatusPill) {
        countdownStatusPill.textContent = eventState.countdownEnabled ? 'Live' : 'Off';
        countdownStatusPill.classList.toggle('status-pill--ready', eventState.countdownEnabled);
        countdownStatusPill.classList.toggle('status-pill--upcoming', !eventState.countdownEnabled);
    }
    if (eventsActiveDot) {
        eventsActiveDot.classList.toggle('hidden', !eventState.countdownEnabled && eventState.eventTheme === 'none');
    }
    if (headerCountdownPill) {
        headerCountdownPill.classList.toggle('hidden', !eventState.countdownEnabled);
    }
    if (toggleCountdownBtn) {
        toggleCountdownBtn.textContent = eventState.countdownEnabled ? 'Update on Projector' : 'Show on Projector';
    }

    renderDefaultTextPresets();
    updateCountdownDisplayTick();
    updatePreviewBoxesUI();
}

function updateCountdownDisplayTick() {
    const rem = (eventState.countdownTargetMs || getDefaultNewYearTargetMs()) - Date.now();
    const text = getCountdownShortDisplay();
    const done = rem <= 0;

    if (portalCountdownReadout) {
        portalCountdownReadout.textContent = done ? (eventState.countdownCompleteTitle || '00:00:00') : text;
    }
    if (portalCountdownTitlePreview) {
        portalCountdownTitlePreview.textContent = eventState.countdownTitle || 'Event Countdown';
    }
    if (portalCountdownCard) {
        portalCountdownCard.classList.toggle('is-celebrating', done && eventState.countdownEnabled);
    }
    if (portalCountdownHint) {
        portalCountdownHint.textContent = eventState.countdownEnabled
            ? (done ? 'Celebration active on projector!' : `Live on projector (${eventState.countdownMode === 'fullscreen' ? 'Full Screen' : 'Corner Timer'})`)
            : 'Click "Show on Projector" when ready';
    }
    if (headerCountdownText && eventState.countdownEnabled) {
        headerCountdownText.textContent = done ? '00:00 Celebration!' : text;
    }
    if (eventState.countdownEnabled && eventState.countdownMode === 'fullscreen' && !liveContent) {
        livePreviewContent.textContent = `${eventState.countdownTitle}\n${done ? (eventState.countdownCompleteTitle || '00:00') : text}`;
    }
}

if (saveTextPresetBtn) saveTextPresetBtn.addEventListener('click', saveCustomTextPreset);
if (newPresetNameInput) {
    newPresetNameInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            saveCustomTextPreset();
        }
    });
}
if (eventThemeSelect) {
    eventThemeSelect.addEventListener('change', () => {
        eventState.eventTheme = eventThemeSelect.value;
        syncEventsUIToState();
        saveSettings(false);
        if (eventState.eventTheme === 'newyear') sendCommand('trigger_fx', { fx: 'fireworks' });
        else if (eventState.eventTheme === 'christmas') sendCommand('trigger_fx', { fx: 'christmas_glow' });
        else if (eventState.eventTheme === 'special') sendCommand('trigger_fx', { fx: 'sparkles' });
    });
}

// Mark active preset as custom when typing manually in Default Text fields
['defSub1', 'defSub2', 'defMain', 'defLoc'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
        el.addEventListener('input', () => {
            updatePreviewBoxesUI();
        });
    }
});

// Quick target buttons
document.getElementById('presetTargetNewYear')?.addEventListener('click', () => {
    eventState.countdownTargetMs = getDefaultNewYearTargetMs();
    eventState.countdownTitle = 'புத்தாண்டு வரவேற்பு • Countdown to 2027';
    eventState.countdownCompleteTitle = 'இனிய புத்தாண்டு நல்வாழ்த்துக்கள்!';
    eventState.countdownCompleteSub = '2027 • தூய யோவான் ஆலயம்';
    syncEventsUIToState();
    saveSettings(true);
    showToast('Target set to New Year 2027');
});
document.getElementById('presetTargetChristmas')?.addEventListener('click', () => {
    eventState.countdownTargetMs = getDefaultChristmasTargetMs();
    eventState.countdownTitle = 'கிறிஸ்துமஸ் வரவேற்பு • Christmas Countdown';
    eventState.countdownCompleteTitle = 'கிறிஸ்துமஸ் நல்வாழ்த்துக்கள்!';
    eventState.countdownCompleteSub = 'இயேசு கிறிஸ்து பிறப்பு பெருவிழா';
    syncEventsUIToState();
    saveSettings(true);
    showToast('Target set to Christmas');
});
document.getElementById('presetTargetTest1Min')?.addEventListener('click', () => {
    eventState.countdownTargetMs = Date.now() + 61000;
    syncEventsUIToState();
    saveSettings(true);
    showToast('Test countdown set to 1 minute from now');
});

countdownTargetInput?.addEventListener('change', () => {
    const parsed = new Date(countdownTargetInput.value).getTime();
    if (!Number.isNaN(parsed)) {
        eventState.countdownTargetMs = parsed;
        updateCountdownDisplayTick();
        saveSettings(true);
    }
});
countdownTitleInput?.addEventListener('input', () => {
    eventState.countdownTitle = countdownTitleInput.value;
    updateCountdownDisplayTick();
    saveSettings(true);
});
countdownCompleteTitle?.addEventListener('input', () => {
    eventState.countdownCompleteTitle = countdownCompleteTitle.value;
    saveSettings(true);
});
countdownCompleteSub?.addEventListener('input', () => {
    eventState.countdownCompleteSub = countdownCompleteSub.value;
    saveSettings(true);
});

document.querySelectorAll('.countdown-mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        eventState.countdownMode = btn.dataset.cdMode;
        syncEventsUIToState();
        saveSettings(true);
    });
});

toggleCountdownBtn?.addEventListener('click', () => {
    eventState.countdownEnabled = true;
    syncEventsUIToState();
    saveSettings(false);
    if (eventState.countdownMode === 'fullscreen') {
        clearScreen();
    }
    showToast('Countdown is live on projector!');
});

resetCountdownBtn?.addEventListener('click', () => {
    eventState.countdownEnabled = false;
    syncEventsUIToState();
    saveSettings(false);
    showToast('Countdown hidden');
});

headerCountdownPill?.addEventListener('click', (e) => {
    e.stopPropagation();
    openNavPopupById('popupEvents');
});

document.querySelectorAll('.fx-chip-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const fx = btn.dataset.fx;
        sendCommand('trigger_fx', { fx });
        showToast(`Triggered ${btn.textContent} animation on projector!`);
    });
});

// Keep portal countdown readout ticking smoothly every second
setInterval(updateCountdownDisplayTick, 1000);

// ═══════════════════════════════════════════════
//  Single-Slide Editor Modal (Commits to Firebase Backend)
// ═══════════════════════════════════════════════
let editingSlideIdx = -1;

const editSlideModal         = document.getElementById('editSlideModal');
const editSlideModalTitle    = document.getElementById('editSlideModalTitle');
const editSlideModalSub      = document.getElementById('editSlideModalSub');
const closeEditSlideModalBtn = document.getElementById('closeEditSlideModalBtn');
const cancelEditSlideBtn     = document.getElementById('cancelEditSlideBtn');
const saveSingleSlideBtn     = document.getElementById('saveSingleSlideBtn');
const editSlideTextarea      = document.getElementById('editSlideTextarea');
const editSlideRefGroup      = document.getElementById('editSlideRefGroup');
const editSlideRefInput      = document.getElementById('editSlideRefInput');
const editSlideLiveWrap      = document.getElementById('editSlideLiveWrap');
const editSlideUpdateLive    = document.getElementById('editSlideUpdateLive');
const editSlideBackendNote   = document.getElementById('editSlideBackendNote');

function openEditSlideModal(slideIdx) {
    const active = getActivePresentation();
    if (!active || !active.slides || slideIdx < 0 || slideIdx >= active.slides.length) return;

    editingSlideIdx = slideIdx;
    const isTemp = Boolean(tempPresentation);
    const activeId = getActivePresentationId();
    const isThisSlideLive = liveContent !== null && livePageId === activeId && liveSlideIndex === slideIdx;
    const slideRef = (Array.isArray(active.slideRefs) && active.slideRefs[slideIdx]) ? active.slideRefs[slideIdx] : (active.reference || '');

    if (editSlideModalTitle) editSlideModalTitle.textContent = `Edit Slide ${slideIdx + 1}`;
    if (editSlideModalSub) editSlideModalSub.textContent = active.title || '';
    if (editSlideTextarea) editSlideTextarea.value = active.slides[slideIdx] || '';

    const showRef = Boolean(slideRef) || (isTemp && tempPresentation.source === 'bible');
    if (editSlideRefGroup) editSlideRefGroup.classList.toggle('hidden', !showRef);
    if (editSlideRefInput) editSlideRefInput.value = slideRef;

    if (editSlideLiveWrap) editSlideLiveWrap.classList.toggle('hidden', !isThisSlideLive);
    if (editSlideUpdateLive) editSlideUpdateLive.checked = true;

    if (editSlideBackendNote) {
        editSlideBackendNote.textContent = isTemp
            ? 'Updates on stage immediately. Use "Save to Library" to store permanently in Firebase.'
            : 'Changes commit immediately to Firebase backend. (Ctrl+Enter to save)';
    }

    if (editSlideModal) {
        editSlideModal.classList.remove('hidden');
        setTimeout(() => editSlideTextarea?.focus(), 40);
    }
}

function closeEditSlideModal() {
    if (editSlideModal) editSlideModal.classList.add('hidden');
    editingSlideIdx = -1;
}

function saveSingleSlide() {
    const active = getActivePresentation();
    if (!active || editingSlideIdx === -1) return;

    const newText = (editSlideTextarea?.value || '').trim();
    if (!newText) {
        showToast('Slide text cannot be empty');
        editSlideTextarea?.focus();
        return;
    }

    const idx = editingSlideIdx;
    const prevActiveId = getActivePresentationId();
    const prevStagedIdx = currentSlideIndex;
    const wasStaged = prevStagedIdx === idx;
    const wasLive = liveContent !== null && livePageId === prevActiveId && liveSlideIndex === idx;
    const pushLiveNow = wasLive && Boolean(editSlideUpdateLive?.checked);
    const refEdited = editSlideRefGroup && !editSlideRefGroup.classList.contains('hidden');
    const newRef = refEdited ? (editSlideRefInput?.value || '').trim() : ((Array.isArray(active.slideRefs) && active.slideRefs[idx]) || active.reference || '');

    let newActiveId = prevActiveId;

    if (tempPresentation) {
        // Temporary lyrics/Bible item on stage
        tempPresentation.slides[idx] = newText;
        if (refEdited) {
            if (!Array.isArray(tempPresentation.slideRefs)) {
                tempPresentation.slideRefs = tempPresentation.slides.map(() => tempPresentation.reference || '');
            }
            tempPresentation.slideRefs[idx] = newRef;
        }
        renderSlideList(tempPresentation.slides, tempPresentation.reference || '', tempPresentation.slideRefs);
        showToast(`Slide ${idx + 1} updated on stage!`);
    } else {
        // Library page: persist immediately to Firebase backend!
        const page = currentData[currentPageIndex];
        if (!page) {
            closeEditSlideModal();
            return;
        }

        const updatedSlides = [...page.slides];
        updatedSlides[idx] = newText;
        const updatedSubtitle = updatedSlides[0] ? updatedSlides[0].split('\n')[0].substring(0, 50) : '';

        let customArr = JSON.parse(localStorage.getItem('custom_church_pages') || '[]');

        if (typeof page.id === 'string' && page.id.startsWith('custom_')) {
            page.slides = updatedSlides;
            page.subtitle = updatedSubtitle;
            const cIdx = customArr.findIndex(p => p.id === page.id);
            if (cIdx !== -1) {
                customArr[cIdx].slides = updatedSlides;
                customArr[cIdx].subtitle = updatedSubtitle;
            }
        } else {
            // Built-in page from worship_methods.json -> clone in-place as custom page so backend stores the edit
            deletedPages.push(page.id);
            localStorage.setItem('church_deleted_pages', JSON.stringify(deletedPages));
            const replacement = {
                id: `custom_${Date.now()}`,
                title: page.title,
                subtitle: updatedSubtitle,
                title_en: page.title_en || '',
                folderId: page.folderId || null,
                slides: updatedSlides
            };
            newActiveId = replacement.id;
            currentData[currentPageIndex] = replacement;
            customArr.push(replacement);
        }

        localStorage.setItem('custom_church_pages', JSON.stringify(customArr));
        // Commit order + customPages + deletedPages straight to Firebase backend
        saveOrder();
        renderPageList(currentData);
        renderSlideList(currentData[currentPageIndex].slides);

        // Keep live highlight attached if a built-in page was converted in-place
        if (livePageId === prevActiveId) {
            livePageId = newActiveId;
        }

        showToast(`Slide ${idx + 1} saved to backend!`);
    }

    // Restore selection & update Preview / Live screen seamlessly
    if (wasStaged || pushLiveNow) {
        currentSlideIndex = idx;
        stagedContent = newText;
        stagedReference = newRef;
    } else if (prevStagedIdx !== -1 && prevStagedIdx < slideBlocks.length) {
        currentSlideIndex = prevStagedIdx;
    }

    if (pushLiveNow) {
        liveContent = newText;
        liveReference = newRef;
        livePageId = newActiveId;
        liveSlideIndex = idx;
        sendCommand('show_slide', { content: newText, reference: newRef });
    }

    refreshSlideCardStates();
    updatePreviewBoxesUI();
    closeEditSlideModal();
}

closeEditSlideModalBtn?.addEventListener('click', closeEditSlideModal);
cancelEditSlideBtn?.addEventListener('click', closeEditSlideModal);
saveSingleSlideBtn?.addEventListener('click', saveSingleSlide);
editSlideModal?.addEventListener('click', (e) => {
    if (e.target === editSlideModal) closeEditSlideModal();
});
editSlideTextarea?.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        saveSingleSlide();
    }
});

// ═══════════════════════════════════════════════
//  Init
// ═══════════════════════════════════════════════
window.addEventListener('DOMContentLoaded', () => {
    syncEventsUIToState();
    applyAppearanceToPreviews();
    checkAuth();
});
