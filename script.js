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
        if (typeof showToast === 'function') showToast("Error connecting to database");
    });
}

let currentData = [];
let slideBlocks = [];
let currentPageIndex = -1;
let currentSlideIndex = -1;

const pageListEl = document.getElementById('pageList');
const slideListEl = document.getElementById('slideList');
const searchInput = document.getElementById('searchInput');
const currentPageTitle = document.getElementById('currentPageTitle');
const livePreviewContent = document.getElementById('livePreviewContent');
const openProjectorBtn = document.getElementById('openProjectorBtn');
const clearProjectorBtn = document.getElementById('clearProjectorBtn');
const toastEl = document.getElementById('toast');

async function loadData() {
    try {
        const response = await fetch('worship_methods.json');
        const rawData = await response.json();
        
        currentData = rawData.map(item => {
            // Split content into blocks (assuming blocks are separated by double newlines or similar)
            // But from the viewer it seems it's separated by '\n \n' or paragraphs.
            const rawSlides = item.content.split(/\n\s*\n/);
            const slides = rawSlides.filter(s => s.trim().length > 0).map(s => s.trim());
            
            // Generate a title (first line of the page or just page number)
            let title = `Page ${item.page}`;
            if (slides.length > 0) {
                const firstLine = slides[0].split('\n')[0].substring(0, 30);
                title = `Page ${item.page} - ${firstLine}`;
            }

            return {
                id: item.page,
                title: title,
                slides: slides.length > 0 ? slides : [item.content.trim()] // Fallback if no split happened
            };
        });

        // Load custom items
        const savedCustomPages = localStorage.getItem('custom_church_pages');
        if (savedCustomPages) {
            const parsedCustom = JSON.parse(savedCustomPages);
            currentData = [...parsedCustom, ...currentData];
        }

        renderPageList(currentData);
    } catch (error) {
        console.error('Error loading presentation data:', error);
        showToast('Failed to load content. Ensure worship_methods.json exists.');
    }
}

function renderPageList(data) {
    pageListEl.innerHTML = '';
    data.forEach((page, index) => {
        const li = document.createElement('li');
        li.className = 'page-item';
        li.textContent = page.title;
        li.onclick = () => selectPage(index);
        pageListEl.appendChild(li);
    });
}

function selectPage(index) {
    if (currentPageIndex !== -1) {
        pageListEl.children[currentPageIndex]?.classList.remove('active');
    }
    currentPageIndex = index;
    pageListEl.children[currentPageIndex]?.classList.add('active');
    
    const page = currentData[index];
    currentPageTitle.textContent = page.title;
    
    renderSlideList(page.slides);
}

function renderSlideList(slides) {
    slideListEl.innerHTML = '';
    slideBlocks = [];
    currentSlideIndex = -1;

    if (slides.length === 0) {
        slideListEl.innerHTML = `
            <div class="empty-state">
                <p>No content on this page.</p>
            </div>
        `;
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

function presentSlide(index, content) {
    if (currentSlideIndex !== -1 && slideBlocks[currentSlideIndex]) {
        slideBlocks[currentSlideIndex].classList.remove('active');
    }
    currentSlideIndex = index;
    if (slideBlocks[currentSlideIndex]) {
        slideBlocks[currentSlideIndex].classList.add('active');
    }

    // Update Live Preview
    livePreviewContent.textContent = content;
    livePreviewContent.innerHTML = livePreviewContent.innerHTML; // Allow styling if needed later

    // Send to Firebase
    sendCommand('show_slide', { content: content });
}

function clearScreen() {
    if (currentSlideIndex !== -1 && slideBlocks[currentSlideIndex]) {
        slideBlocks[currentSlideIndex].classList.remove('active');
    }
    currentSlideIndex = -1;
    
    livePreviewContent.innerHTML = '<em>Screen is clear</em>';
    
    // Send to Firebase
    sendCommand('clear_slide');
}

let currentFontSize = 5.0; // vw
const decreaseFontBtn = document.getElementById('decreaseFontBtn');
const increaseFontBtn = document.getElementById('increaseFontBtn');
const currentFontSizeDisplay = document.getElementById('currentFontSizeDisplay');

function updateFontSize(delta) {
    currentFontSize += delta;
    if (currentFontSize < 2) currentFontSize = 2;
    if (currentFontSize > 20) currentFontSize = 20;
    
    currentFontSizeDisplay.textContent = currentFontSize.toFixed(1) + 'vw';
    
    // Send to Firebase
    sendCommand('change_font_size', { size: currentFontSize + 'vw' });
}

decreaseFontBtn.addEventListener('click', () => updateFontSize(-0.5));
increaseFontBtn.addEventListener('click', () => updateFontSize(0.5));

searchInput.addEventListener('input', (e) => {
    const term = e.target.value.toLowerCase();
    const filtered = currentData.filter(page => {
        return page.title.toLowerCase().includes(term) || 
               page.slides.some(s => s.toLowerCase().includes(term));
    });
    renderPageList(filtered);
});

openProjectorBtn.addEventListener('click', () => {
    window.open('projector.html', 'ChurchProjector', 'width=1280,height=720,menubar=no,toolbar=no,location=no,status=no');
    showToast('Projector window opened!');
});

clearProjectorBtn.addEventListener('click', clearScreen);

function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.remove('hidden');
    setTimeout(() => {
        toastEl.classList.add('hidden');
    }, 3000);
}

// Modal Logic
const addCustomTextBtn = document.getElementById('addCustomTextBtn');
const addTextModal = document.getElementById('addTextModal');
const closeModalBtn = document.getElementById('closeModalBtn');
const cancelModalBtn = document.getElementById('cancelModalBtn');
const saveCustomTextBtn = document.getElementById('saveCustomTextBtn');
const customTitleInput = document.getElementById('customTitle');
const customContentInput = document.getElementById('customContent');

function openModal() {
    customTitleInput.value = '';
    customContentInput.value = '';
    addTextModal.classList.remove('hidden');
}

function closeModal() {
    addTextModal.classList.add('hidden');
}

function saveCustomText() {
    const title = customTitleInput.value.trim() || 'Untitled';
    const content = customContentInput.value.trim();
    if (!content) {
        showToast('Content cannot be empty');
        return;
    }

    const rawSlides = content.split(/\n\s*\n/);
    const slides = rawSlides.filter(s => s.trim().length > 0).map(s => s.trim());

    const newPage = {
        id: 'custom_' + Date.now(),
        title: title,
        slides: slides
    };

    // Save to beginning of currentData to show up top
    currentData.unshift(newPage);
    renderPageList(currentData);

    // Persist to localStorage
    const savedCustomPages = localStorage.getItem('custom_church_pages');
    let customArr = [];
    if (savedCustomPages) {
        customArr = JSON.parse(savedCustomPages);
    }
    customArr.unshift(newPage);
    localStorage.setItem('custom_church_pages', JSON.stringify(customArr));

    closeModal();
    showToast('Custom text saved successfully!');
}

addCustomTextBtn.addEventListener('click', openModal);
closeModalBtn.addEventListener('click', closeModal);
cancelModalBtn.addEventListener('click', closeModal);
saveCustomTextBtn.addEventListener('click', saveCustomText);

// Initialize
window.addEventListener('DOMContentLoaded', loadData);
