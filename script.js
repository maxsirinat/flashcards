// ---------------- Supabase ----------------
const SUPABASE_URL = 'https://kcoxoyxsmhttdcskvgmx.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_f1ZJexdYYq7Bibi-X5D1MQ_hmCnCicm';
// Initialize Supabase after the page loads so a delayed CDN script cannot
// stop the rest of the interface and its click handlers from working.
let supabaseClient = null;

let authMode = 'login';
let currentUser = null;
let currentProject = null;
let editingCardId = null;
let projects = [];
let studyQueue = [];
let studyTotal = 0;
let studyFlipped = false;
let authRequestInProgress = false;

document.addEventListener('DOMContentLoaded', () => {
  try {
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      throw new Error('Supabase library did not load. Please refresh the page or check your connection.');
    }
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true
      }
    });
  } catch (error) {
    console.error('Supabase initialization failed:', error);
  }

  const authForm = document.getElementById('auth-form');
  authForm.addEventListener('submit', handleAuthSubmit);
  authForm.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      handleAuthSubmit(event);
    }
  });
  // Handle the visible button directly as well as keyboard submission.
  document.getElementById('auth-submit').addEventListener('click', handleAuthSubmit);
  document.getElementById('close-auth-button').addEventListener('click', closeAuthScreen);
  document.getElementById('open-login-button').addEventListener('click', () => openAuthScreen('login'));
  document.getElementById('open-signup-button').addEventListener('click', () => openAuthScreen('signup'));
  document.getElementById('hero-start-button').addEventListener('click', () => openAuthScreen('signup'));
  document.getElementById('preview-project-button').addEventListener('click', () => openAuthScreen('login'));
  document.getElementById('auth-screen').addEventListener('click', (event) => {
    if (event.target.id === 'auth-screen') closeAuthScreen();
  });
  document.getElementById('auth-switch-button').addEventListener('click', toggleAuthMode);
  document.getElementById('logout-button').addEventListener('click', handleLogout);
  document.getElementById('home-button').addEventListener('click', showProjectsView);
  document.getElementById('create-project-button').addEventListener('click', () => {
    if (!currentUser) { openAuthScreen('login'); return; }
    openProjectModal();
  });
  document.getElementById('project-form').addEventListener('submit', createProject);
  document.getElementById('close-project-modal').addEventListener('click', closeProjectModal);
  document.getElementById('cancel-project-modal').addEventListener('click', closeProjectModal);
  document.getElementById('project-modal').addEventListener('click', (event) => {
    if (event.target.id === 'project-modal') closeProjectModal();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeProjectModal();
      closeAuthScreen();
    }
  });
  document.getElementById('back-to-projects').addEventListener('click', showProjectsView);
  document.getElementById('flashcard-form').addEventListener('submit', saveFlashcard);
  // Enter saves the vocabulary; Shift+Enter inserts a new line.
  document.getElementById('word-input').addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    const form = document.getElementById('flashcard-form');
    if (form.requestSubmit) form.requestSubmit();
    else document.getElementById('save-card-button').click();
  });
  document.getElementById('vocabulary-image-input').addEventListener('change', handleScanImageSelected);
  document.getElementById('scan-image-button').addEventListener('click', scanVocabularyImage);
  document.getElementById('save-scanned-words-button').addEventListener('click', saveScannedVocabulary);
  document.getElementById('vocabulary-pdf-input').addEventListener('change', handlePdfSelected);
  document.getElementById('scan-pdf-button').addEventListener('click', scanVocabularyPdf);
  document.getElementById('cancel-edit-button').addEventListener('click', resetFlashcardForm);
  document.getElementById('delete-project-button').addEventListener('click', deleteCurrentProject);
  document.getElementById('start-study-button').addEventListener('click', startFlashcardStudy);
  document.getElementById('study-card').addEventListener('click', flipStudyCard);
  document.getElementById('study-wrong-button').addEventListener('click', () => answerStudyCard(false));
  document.getElementById('study-right-button').addEventListener('click', () => answerStudyCard(true));
  document.getElementById('exit-study-button').addEventListener('click', exitFlashcardStudy);

  if (!supabaseClient) {
    showAuthMessage('Unable to connect to the sign-in service. Please refresh the page and try again.', 'error');
    return;
  }

  // Restore existing sessions through Supabase's INITIAL_SESSION event.
  // Ignore an empty INITIAL_SESSION so it cannot overwrite a successful login.
  supabaseClient.auth.onAuthStateChange((event, session) => {
    if (session?.user) {
      currentUser = session.user;
      showAuthenticatedApp(session.user);
      if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        window.setTimeout(() => loadProjects(), 0);
      }
      return;
    }

    if (event === 'SIGNED_OUT' || event === 'USER_DELETED') {
      currentUser = null;
      currentProject = null;
      projects = [];
      showPublicLanding();
    }
  });
});

// ---------------- Authentication ----------------
function showAuthenticatedApp(user) {
  document.getElementById('auth-screen').hidden = true;
  document.getElementById('public-landing').hidden = true;
  document.getElementById('app-container').style.display = 'flex';
  document.body.classList.remove('auth-open');
  document.getElementById('user-email').textContent = user.email || 'User';
}

function showPublicLanding() {
  document.getElementById('app-container').style.display = 'none';
  document.getElementById('public-landing').hidden = false;
  document.getElementById('auth-screen').hidden = true;
  document.body.classList.remove('auth-open');
}

function showAuthScreen() {
  // Kept as a compatibility helper for any existing UI code.
  showPublicLanding();
}

function openAuthScreen(mode = 'login') {
  authMode = mode;
  updateAuthModeUI();
  document.getElementById('auth-screen').hidden = false;
  document.body.classList.add('auth-open');
  showAuthMessage('');
  setTimeout(() => document.getElementById('auth-email').focus(), 40);
}

function closeAuthScreen() {
  document.getElementById('auth-screen').hidden = true;
  document.body.classList.remove('auth-open');
}

function updateAuthModeUI() {
  const isSignup = authMode === 'signup';
  document.getElementById('auth-title').textContent = isSignup ? 'Create an Account' : 'Welcome';
  document.getElementById('auth-description').textContent = isSignup
    ? 'Sign up to create your flashcard library.'
    : 'Log in to access your flashcard projects';
  document.getElementById('auth-submit').textContent = isSignup ? 'Sign up' : 'Log in';
  document.getElementById('auth-password').autocomplete = isSignup ? 'new-password' : 'current-password';
  document.getElementById('auth-switch').firstChild.textContent = isSignup ? 'Already have an account? ' : 'Don't have an account?  ';
  document.getElementById('auth-switch-button').textContent = isSignup ? 'Log in' : 'Sign up';
}

function toggleAuthMode() {
  authMode = authMode === 'login' ? 'signup' : 'login';
  updateAuthModeUI();
  showAuthMessage('');
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  if (authRequestInProgress) return;
  if (!supabaseClient) {
    showAuthMessage('Sign-in service is unavailable. Please refresh the page and try again.', 'error');
    return;
  }

  const submittedMode = authMode;
  const email = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value;
  const button = document.getElementById('auth-submit');

  if (!email || !password) {
    showAuthMessage('Please enter both your email and password.', 'error');
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showAuthMessage('Please enter a valid email address.', 'error');
    document.getElementById('auth-email').focus();
    return;
  }
  if (submittedMode === 'signup' && password.length < 6) {
    showAuthMessage('Password must be at least 6 characters long.', 'error');
    document.getElementById('auth-password').focus();
    return;
  }

  authRequestInProgress = true;
  button.disabled = true;
  button.textContent = submittedMode === 'signup' ? 'Creating account...' : 'Logging in...';
  showAuthMessage(submittedMode === 'signup' ? 'Creating your account...' : 'Checking your login details...');

  try {
    let timeoutId;
    const authRequest = submittedMode === 'signup'
      ? supabaseClient.auth.signUp({ email, password })
      : supabaseClient.auth.signInWithPassword({ email, password });
    const authResult = await Promise.race([
      authRequest,
      new Promise((_, reject) => {
        timeoutId = window.setTimeout(() => reject(new Error('The sign-in request timed out. Please check your internet connection and try again.')), 15000);
      })
    ]).finally(() => window.clearTimeout(timeoutId));
    if (authResult.error) throw authResult.error;

    if (submittedMode === 'signup' && !authResult.data?.session) {
      showAuthMessage('Account created. Check your email if confirmation is required, then log in.', 'success');
      return;
    }

    // Use the session returned by the login request directly. A second
    // getSession() call can race with the auth-state callback.
    const activeSession = authResult.data?.session;
    if (!activeSession?.user) {
      throw new Error('No active session was returned. Check whether email confirmation is required, then try again.');
    }

    currentUser = activeSession.user;
    showAuthenticatedApp(activeSession.user);
    closeAuthScreen();
    await loadProjects();
  } catch (error) {
    // Keep the login dialog open so the user can read and correct the problem.
    document.getElementById('auth-screen').hidden = false;
    document.body.classList.add('auth-open');
    showAuthMessage(getFriendlyAuthError(error), 'error');
  } finally {
    authRequestInProgress = false;
    button.disabled = false;
    button.textContent = authMode === 'signup' ? 'Sign up' : 'Log in';
  }
}

async function handleLogout() {
  const { error } = await supabaseClient.auth.signOut();
  if (error) alert('Unable to log out. Please try again.');
}

function showAuthMessage(message, type = '') {
  const element = document.getElementById('auth-message');
  element.textContent = message;
  element.className = 'auth-message' + (type ? ' ' + type : '');
}

function getFriendlyAuthError(error) {
  const message = (error?.message || '').toLowerCase();
  if (message.includes('invalid login credentials')) return 'Invalid email or password.';
  if (message.includes('email not confirmed')) return 'This account requires email confirmation. Check the Confirm email setting in Supabase.';
  if (message.includes('user already registered')) return 'An account with this email already exists. Please log in.';
  if (message.includes('password')) return 'Password does not meet the requirements. Please try again.';
  if (message.includes('rate limit')) return 'Too many attempts. Please wait a moment and try again.';
  return error?.message || 'Something went wrong. Please try again.';
}

// ---------------- Projects ----------------
async function loadProjects() {
  if (!currentUser) return;
  setMessage('projects-message', 'Loading projects...');
  const { data, error } = await supabaseClient
    .from('flashcard_projects')
    .select('id, title, description, created_at')
    .order('created_at', { ascending: false });

  if (error) {
    renderProjects([]);
    setMessage('projects-message', 'Failed to load projects: ' + explainDatabaseError(error), 'error');
    return;
  }

  projects = data || [];
  setMessage('projects-message', '');
  renderProjects(projects);
}

function renderProjects(items) {
  const list = document.getElementById('projects-list');
  const empty = document.getElementById('projects-empty');
  list.replaceChildren();
  empty.hidden = items.length > 0;

  items.forEach(project => {
    const card = document.createElement('article');
    card.className = 'project-card';

    const icon = document.createElement('div');
    icon.className = 'project-card-icon';
    icon.textContent = '▤';

    const title = document.createElement('h3');
    title.textContent = project.title;

    const description = document.createElement('p');
    description.textContent = project.description || 'No description';

    const openButton = document.createElement('button');
    openButton.type = 'button';
    openButton.className = 'project-open-button';
    openButton.textContent = 'Open Project →';
    openButton.addEventListener('click', () => openProject(project));

    card.append(icon, title, description, openButton);
    list.appendChild(card);
  });
}

function openProjectModal() {
  const modal = document.getElementById('project-modal');
  modal.hidden = false;
  document.body.classList.add('modal-open');
  document.getElementById('project-form').reset();
  setProjectModalMessage('');
  setTimeout(() => document.getElementById('project-name-input').focus(), 30);
}

function closeProjectModal() {
  const modal = document.getElementById('project-modal');
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  document.body.classList.remove('modal-open');
  document.getElementById('create-project-button').focus();
}

function setProjectModalMessage(message, type = '') {
  const element = document.getElementById('project-modal-message');
  element.textContent = message;
  element.className = 'modal-message' + (type ? ' ' + type : '');
}

async function createProject(event) {
  event.preventDefault();
  if (!currentUser) return;

  const titleInput = document.getElementById('project-name-input');
  const descriptionInput = document.getElementById('project-description-input');
  const cleanTitle = titleInput.value.trim();
  const description = descriptionInput.value.trim();
  const button = document.getElementById('submit-project-button');

  if (!cleanTitle) {
    setProjectModalMessage('Please enter a project name.', 'error');
    titleInput.focus();
    return;
  }

  button.disabled = true;
  button.textContent = 'Creating...';
  setProjectModalMessage('');

  const { error } = await supabaseClient.from('flashcard_projects').insert({
    user_id: currentUser.id,
    title: cleanTitle,
    description: description.slice(0, 250)
  });

  if (error) {
    setProjectModalMessage('Failed to create project: ' + explainDatabaseError(error), 'error');
    button.disabled = false;
    button.textContent = 'Create Project';
    return;
  }

  closeProjectModal();
  setMessage('projects-message', 'Project created successfully.', 'success');
  await loadProjects();
  button.disabled = false;
  button.textContent = 'Create Project';
}

async function openProject(project) {
  currentProject = project;
  editingCardId = null;
  document.getElementById('project-detail-view').classList.remove('study-mode');
  document.getElementById('study-panel').hidden = true;
  document.getElementById('project-vocabulary-area').hidden = false;
  document.getElementById('study-launch-panel').hidden = false;
  document.getElementById('projects-view').hidden = true;
  document.getElementById('project-detail-view').hidden = false;
  document.getElementById('current-project-title').textContent = project.title;
  document.getElementById('current-project-description').textContent = project.description || 'Your vocabulary space';
  resetFlashcardForm();
  await loadFlashcards();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showProjectsView() {
  currentProject = null;
  resetFlashcardForm();
  document.getElementById('project-detail-view').hidden = true;
  document.getElementById('projects-view').hidden = false;
  loadProjects();
}

async function deleteCurrentProject() {
  if (!currentProject) return;
  const confirmed = confirm('Delete the project "' + currentProject.title + '" and all vocabulary in it? This action cannot be undone.');
  if (!confirmed) return;

  const { error } = await supabaseClient
    .from('flashcard_projects')
    .delete()
    .eq('id', currentProject.id);

  if (error) {
    alert('Failed to delete project: ' + explainDatabaseError(error));
    return;
  }
  currentProject = null;
  document.getElementById('project-detail-view').hidden = true;
  document.getElementById('projects-view').hidden = false;
  await loadProjects();
}

// ---------------- Flashcards ----------------
async function loadFlashcards() {
  if (!currentProject) return;
  setMessage('flashcard-message', 'Loading vocabulary...');
  const { data, error } = await supabaseClient
    .from('flashcards')
    .select('id, word, translation, created_at')
    .eq('project_id', currentProject.id)
    .order('created_at', { ascending: false });

  if (error) {
    renderFlashcards([]);
    setMessage('flashcard-message', 'Failed to load vocabulary: ' + explainDatabaseError(error), 'error');
    return;
  }

  renderFlashcards(data || []);
  setMessage('flashcard-message', '');
}

function renderFlashcards(cards) {
  const list = document.getElementById('flashcards-list');
  const empty = document.getElementById('flashcards-empty');
  list.replaceChildren();
  empty.hidden = cards.length > 0;
  document.getElementById('vocabulary-count').textContent = cards.length + ' words';

  cards.forEach(cardData => {
    const card = document.createElement('article');
    card.className = 'vocabulary-card';

    const content = document.createElement('div');
    content.className = 'vocabulary-content';
    const word = document.createElement('h4');
    word.textContent = cardData.word;
    const translation = document.createElement('p');
    translation.textContent = cardData.translation || 'No translation added';
    content.append(word, translation);

    const actions = document.createElement('div');
    actions.className = 'vocabulary-actions';
    const editButton = document.createElement('button');
    editButton.type = 'button';
    editButton.className = 'small-action-button';
    editButton.textContent = 'Edit';
    editButton.addEventListener('click', () => startEditCard(cardData));
    const deleteButton = document.createElement('button');
    deleteButton.type = 'button';
    deleteButton.className = 'small-action-button delete-action';
    deleteButton.textContent = 'Delete';
    deleteButton.addEventListener('click', () => deleteFlashcard(cardData));
    actions.append(editButton, deleteButton);

    card.append(content, actions);
    list.appendChild(card);
  });
}

async function saveFlashcard(event) {
  event.preventDefault();
  if (!currentProject || !currentUser) return;

  const rawWords = document.getElementById('word-input').value.trim();
  const translation = document.getElementById('translation-input').value.trim();
  if (!rawWords) {
    setMessage('flashcard-message', 'Please enter an English word.', 'error');
    return;
  }

  // Extract English vocabulary tokens. Whitespace, commas, and new lines
  // naturally separate words; apostrophes and hyphens inside words are kept.
  const words = rawWords.match(/[A-Za-z]+(?:['’\\-][A-Za-z]+)*/g) || [];
  if (!words.length) {
    setMessage('flashcard-message', 'No valid English words found. Please check your input.', 'error');
    return;
  }

  const wasEditing = Boolean(editingCardId);
  if (wasEditing && words.length > 1) {
    setMessage('flashcard-message', 'You can edit only one word at a time. Please enter a single word.', 'error');
    return;
  }
  if (!wasEditing && words.length > 1 && translation) {
    setMessage('flashcard-message', 'When adding multiple words, leave the translation field empty so each word can be translated separately.', 'error');
    return;
  }

  const button = document.getElementById('save-card-button');
  button.disabled = true;
  button.textContent = words.length > 1 ? 'Translating and adding vocabulary...' : (wasEditing ? 'Saving...' : 'Adding...');

  try {
    if (wasEditing) {
      let finalTranslation = translation;
      if (!finalTranslation) {
        setMessage('flashcard-message', 'Translating vocabulary...');
        finalTranslation = await translateEnglishToThai(words[0]);
      }
      const result = await supabaseClient.from('flashcards')
        .update({ word: words[0], translation: finalTranslation })
        .eq('id', editingCardId)
        .eq('project_id', currentProject.id);
      if (result.error) throw result.error;
    } else {
      // Save each vocabulary word as its own database row / flashcard.
      // This gives every word an independent card ID and study entry.
      for (let index = 0; index < words.length; index++) {
        const word = words[index];
        let wordTranslation = translation;
        if (words.length > 1 || !wordTranslation) {
          setMessage('flashcard-message', words.length > 1
            ? 'Translating word ' + (index + 1) + ' of ' + words.length + ': ' + word
            : 'Translating vocabulary...');
          wordTranslation = await translateEnglishToThai(word);
        }

        const { error } = await supabaseClient.from('flashcards').insert({
          user_id: currentUser.id,
          project_id: currentProject.id,
          word,
          translation: wordTranslation
        });
        if (error) throw error;
      }
    }

    resetFlashcardForm();
    setMessage('flashcard-message', wasEditing
      ? 'Vocabulary updated.'
      : 'Saved ' + words.length + ' flashcards successfully.', 'success');
    await loadFlashcards();
  } catch (error) {
    setMessage('flashcard-message', 'Failed to save: ' + explainDatabaseError(error), 'error');
  } finally {
    button.disabled = false;
    button.textContent = editingCardId ? 'Save Changes' : 'Save Vocabulary';
  }
}
function startEditCard(cardData) {
  editingCardId = cardData.id;
  document.getElementById('word-input').value = cardData.word;
  document.getElementById('translation-input').value = cardData.translation || '';
  document.getElementById('save-card-button').textContent = 'Save Changes';
  document.getElementById('cancel-edit-button').hidden = false;
  document.getElementById('word-input').focus();
  document.querySelector('.add-card-panel').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function resetFlashcardForm() {
  editingCardId = null;
  const form = document.getElementById('flashcard-form');
  if (!form) return;
  form.reset();
  document.getElementById('save-card-button').textContent = 'Save Vocabulary';
  document.getElementById('cancel-edit-button').hidden = true;
}

async function deleteFlashcard(cardData) {
  if (!confirm('Delete the word "' + cardData.word + '"?')) return;
  const { error } = await supabaseClient.from('flashcards')
    .delete()
    .eq('id', cardData.id)
    .eq('project_id', currentProject.id);
  if (error) {
    setMessage('flashcard-message', 'Failed to delete word: ' + explainDatabaseError(error), 'error');
    return;
  }
  if (editingCardId === cardData.id) resetFlashcardForm();
  await loadFlashcards();
  setMessage('flashcard-message', 'Word deleted.', 'success');
}

// ---------------- Image OCR vocabulary import ----------------
let selectedVocabularyImage = null;
let scanImageObjectUrl = null;

function handleScanImageSelected(event) {
  const file = event.target.files?.[0];
  const scanButton = document.getElementById('scan-image-button');
  const preview = document.getElementById('scan-image-preview');
  const review = document.getElementById('scan-review-area');
  document.getElementById('scan-status').textContent = '';
  review.hidden = true;
  if (!file) {
    selectedVocabularyImage = null;
    scanButton.disabled = true;
    preview.hidden = true;
    return;
  }
  if (!file.type.startsWith('image/')) {
    setScanStatus('Please choose an image file.', true);
    event.target.value = '';
    return;
  }
  if (file.size > 12 * 1024 * 1024) {
    setScanStatus('Image is too large. Please choose a file under 12 MB.', true);
    event.target.value = '';
    return;
  }
  selectedVocabularyImage = file;
  if (scanImageObjectUrl) URL.revokeObjectURL(scanImageObjectUrl);
  scanImageObjectUrl = URL.createObjectURL(file);
  preview.src = scanImageObjectUrl;
  preview.hidden = false;
  scanButton.disabled = false;
  setScanStatus('Image selected. Ready to scan.');
}

async function scanVocabularyImage() {
  if (!selectedVocabularyImage) return;
  const button = document.getElementById('scan-image-button');
  const review = document.getElementById('scan-review-area');
  button.disabled = true;
  review.hidden = true;
  try {
    if (!window.Tesseract) throw new Error('Unable to load the text recognition system. Refresh the page and try again.');
    setScanStatus('Preparing English and Thai text recognition...');
    const result = await Tesseract.recognize(selectedVocabularyImage, 'eng+tha', {
      logger: info => {
        if (info.status === 'recognizing text') {
          setScanStatus('Recognizing English and Thai text: ' + Math.round((info.progress || 0) * 100) + '%');
        } else if (info.status) {
          setScanStatus(info.status.charAt(0).toUpperCase() + info.status.slice(1) + '...');
        }
      }
    });
    const parsed = extractEnglishVocabulary(result.data.text || '');
    if (!parsed.words.length) throw new Error('No English words found in the image. Try a clearer image.');
    document.getElementById('scanned-words-input').value = parsed.words.join('\n');
    review.hidden = false;
    setScanStatus('Found ' + parsed.words.length + ' English words. Thai text, numbers, and symbols were skipped. Please review before saving.');
    review.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } catch (error) {
    setScanStatus(error.message || 'Image scan failed.', true);
  } finally {
    button.disabled = !selectedVocabularyImage;
  }
}
async function saveScannedVocabulary() {
  if (!currentProject || !currentUser) return;
  const input = document.getElementById('scanned-words-input');
  const words = extractEnglishVocabulary(input.value).words;
  if (!words.length) {
    setScanStatus('No English words found. Please enter at least one English word.', true);
    return;
  }
  const button = document.getElementById('save-scanned-words-button');
  button.disabled = true;
  let saved = 0;
  const failed = [];
  try {
    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      setScanStatus('Translating and saving ' + (i + 1) + ' / ' + words.length + ': ' + word);
      try {
        const translation = await translateEnglishToThai(word);
        const { error } = await supabaseClient.from('flashcards').insert({
          user_id: currentUser.id,
          project_id: currentProject.id,
          word,
          translation
        });
        if (error) throw error;
        saved++;
      } catch (error) {
        failed.push(word + ' (' + (error.message || 'Save failed') + ')');
      }
    }
    await loadFlashcards();
    if (failed.length) {
      setScanStatus('Saved ' + saved + ' words, but failed to save ' + failed.length + ' words: ' + failed.join(', '), true);
    } else {
      setScanStatus('Successfully saved ' + saved + ' words. Thai text, numbers, and symbols were skipped.');
      input.value = '';
      document.getElementById('scan-review-area').hidden = true;
      document.getElementById('vocabulary-image-input').value = '';
      selectedVocabularyImage = null;
      document.getElementById('scan-image-preview').hidden = true;
    }
  } finally {
    button.disabled = false;
  }
}
function setScanStatus(message, isError = false) {
  const status = document.getElementById('scan-status');
  status.textContent = message;
  status.classList.toggle('error', isError);
}

// Extract separate English vocabulary tokens only; ignore Thai text, numbers and symbols.
function extractEnglishVocabulary(rawText) {
  const matches = String(rawText || '').match(/[A-Za-z]+(?:['’][A-Za-z]+)*/g) || [];
  const words = [];
  const seen = new Set();
  for (const match of matches) {
    const word = match.replace(/[’]/g, "'").replace(/^'+|'+$/g, '');
    if (word.length < 2 || !/^[A-Za-z]+(?:'[A-Za-z]+)*$/.test(word)) continue;
    const key = word.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    words.push(word);
  }
  return { words };
}

// ---------------- GoodNotes PDF vocabulary import ----------------
let selectedVocabularyPdf = null;

function handlePdfSelected(event) {
  const file = event.target.files?.[0] || null;
  const button = document.getElementById('scan-pdf-button');
  const info = document.getElementById('pdf-file-info');
  const status = document.getElementById('pdf-scan-status');
  status.textContent = '';
  status.classList.remove('error');
  if (!file) {
    selectedVocabularyPdf = null;
    button.disabled = true;
    info.hidden = true;
    return;
  }
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    setPdfScanStatus('Please choose a PDF file.', true);
    event.target.value = '';
    button.disabled = true;
    return;
  }
  if (file.size > 25 * 1024 * 1024) {
    setPdfScanStatus('File exceeds 25 MB. Please reduce its size first.', true);
    event.target.value = '';
    button.disabled = true;
    return;
  }
  selectedVocabularyPdf = file;
  info.textContent = 'Selected file: ' + file.name + ' (' + (file.size / 1024 / 1024).toFixed(1) + ' MB)';
  info.hidden = false;
  button.disabled = false;
  setPdfScanStatus('File selected. Ready to extract vocabulary.');
}

async function scanVocabularyPdf() {
  if (!selectedVocabularyPdf) return;
  const button = document.getElementById('scan-pdf-button');
  const review = document.getElementById('scan-review-area');
  button.disabled = true;
  review.hidden = true;
  try {
    if (!window.pdfjsLib) throw new Error('Unable to load the PDF reader. Please refresh the page.');
    if (!window.Tesseract) throw new Error('Unable to load the text recognition system. Please refresh the page.');
    pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
    setPdfScanStatus('Opening PDF...');
    const buffer = await selectedVocabularyPdf.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
    if (pdf.numPages > 15) {
      throw new Error('This PDF has ' + pdf.numPages + ' pages. A maximum of 15 pages is supported at a time. Please split the file first.');
    }
    setPdfScanStatus('Preparing English and Thai text recognition...');
    const worker = await Tesseract.createWorker('eng+tha', 1, {
      logger: info => {
        if (info.status === 'recognizing text') {
          setPdfScanStatus('Recognizing English and Thai text: ' + Math.round((info.progress || 0) * 100) + '%');
        }
      }
    });
    const allText = [];
    try {
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
        setPdfScanStatus('Reading page ' + pageNumber + ' / ' + pdf.numPages + '...');
        const page = await pdf.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 2.5 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const context = canvas.getContext('2d', { willReadFrequently: true });
        await page.render({ canvasContext: context, viewport }).promise;
        const result = await worker.recognize(canvas);
        if (result.data.text?.trim()) allText.push(result.data.text);
        canvas.width = 0;
        canvas.height = 0;
        page.cleanup();
      }
    } finally {
      await worker.terminate();
    }
    const parsed = extractEnglishVocabulary(allText.join('\n'));
    if (!parsed.words.length) throw new Error('No English words found in the PDF. Try a clearer file.');
    document.getElementById('scanned-words-input').value = parsed.words.join('\n');
    review.hidden = false;
    setPdfScanStatus('Finished reading ' + pdf.numPages + ' pages · Found ' + parsed.words.length + ' English words. Thai text, numbers, and symbols were skipped. Please review before saving.');
    review.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } catch (error) {
    setPdfScanStatus(error.message || 'Failed to read PDF.', true);
  } finally {
    button.disabled = !selectedVocabularyPdf;
  }
}
function setPdfScanStatus(message, isError = false) {
  const status = document.getElementById('pdf-scan-status');
  status.textContent = message;
  status.classList.toggle('error', isError);
}

// ---------------- Translation ----------------
async function translateEnglishToThai(word) {
  const cleanWord = word.trim();
  if (!cleanWord) throw new Error('No word to translate.');

  // Try MyMemory first, then use the Google Translate endpoint as a fallback.
  const providers = [
    async () => {
      const url = 'https://api.mymemory.translated.net/get?q=' +
        encodeURIComponent(cleanWord) + '&langpair=en|th';
      const response = await fetch(url);
      if (!response.ok) throw new Error('MyMemory unavailable');
      const data = await response.json();
      const translated = data?.responseData?.translatedText?.trim();
      if (data.responseStatus !== 200 || !translated ||
          translated.toLowerCase() === cleanWord.toLowerCase()) {
        throw new Error('MyMemory could not translate this word');
      }
      return translated;
    },
    async () => {
      const url = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=th&dt=t&q=' +
        encodeURIComponent(cleanWord);
      const response = await fetch(url);
      if (!response.ok) throw new Error('Google Translate unavailable');
      const data = await response.json();
      const translated = Array.isArray(data?.[0])
        ? data[0].map(part => part?.[0] || '').join('').trim()
        : '';
      if (!translated || translated.toLowerCase() === cleanWord.toLowerCase()) {
        throw new Error('Google Translate could not translate this word');
      }
      return translated;
    }
  ];

  let lastError;
  for (const provider of providers) {
    try {
      return await provider();
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error('Unable to translate "' + cleanWord + '" right now. Please enter a translation manually and try again.');
}

// ---------------- Flashcard Study ----------------
function shuffleCards(cards) {
  const shuffled = [...cards];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

async function startFlashcardStudy() {
  const button = document.getElementById('start-study-button');
  const status = document.getElementById('study-status');
  if (!currentProject) {
    status.textContent = 'Project not found. Please go back and select a project.';
    status.classList.add('error');
    return;
  }

  button.disabled = true;
  button.textContent = 'Preparing flashcards...';
  status.textContent = 'Loading project vocabulary';
  status.classList.remove('error');

  try {
    const { data, error } = await supabaseClient
      .from('flashcards')
      .select('id, word, translation')
      .eq('project_id', currentProject.id);

    if (error) throw error;
    if (!data?.length) {
      status.textContent = 'This project has no vocabulary yet. Please add some words first.';
      status.classList.add('error');
      return;
    }

    // Automatically add translations for older vocabulary entries saved without a translation.
    const missingTranslations = data.filter(card => !card.translation?.trim());
    for (let i = 0; i < missingTranslations.length; i++) {
      const card = missingTranslations[i];
      status.textContent = 'Translating missing vocabulary ' + (i + 1) + ' / ' + missingTranslations.length;
      const translation = await translateEnglishToThai(card.word);
      const { error: updateError } = await supabaseClient
        .from('flashcards')
        .update({ translation })
        .eq('id', card.id)
        .eq('project_id', currentProject.id);
      if (updateError) throw updateError;
      card.translation = translation;
    }

    studyQueue = shuffleCards(data);
    studyTotal = data.length;
    studyFlipped = false;
    const restartButton = document.getElementById('study-restart-button');
    if (restartButton) restartButton.hidden = true;
    document.getElementById('study-card').disabled = false;
    document.getElementById('study-launch-panel').hidden = true;
    document.getElementById('project-vocabulary-area').hidden = true;
    document.getElementById('project-detail-view').classList.add('study-mode');
    document.getElementById('study-panel').hidden = false;
    status.textContent = '';
    renderStudyCard();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (error) {
    status.textContent = 'Unable to start: ' + explainDatabaseError(error);
    status.classList.add('error');
  } finally {
    button.disabled = false;
    button.textContent = '▶ Start Flashcards';
  }
}

function renderStudyCard() {
  const cardElement = document.getElementById('study-card');
  const actions = document.getElementById('study-actions');
  if (!studyQueue.length) {
    showStudyCompletion();
    return;
  }
  studyFlipped = false;
  const card = studyQueue[0];
  document.getElementById('study-card-label').textContent = 'WORD';
  document.getElementById('study-card-word').textContent = card.word;
  document.getElementById('study-card-hint').textContent = 'Tap the card to reveal the meaning';
  document.getElementById('study-progress').textContent = (studyTotal - studyQueue.length + 1) + ' / ' + studyTotal;
  document.getElementById('study-remaining').textContent = '' + studyQueue.length + ' cards remaining in this round';
  document.getElementById('study-progress-fill').style.width =
    ((studyTotal - studyQueue.length) / studyTotal * 100) + '%';
  actions.hidden = true;
  cardElement.classList.remove('is-flipped');
}

function flipStudyCard() {
  if (!studyQueue.length) return;
  const card = studyQueue[0];
  studyFlipped = !studyFlipped;
  document.getElementById('study-card-label').textContent = studyFlipped ? 'MEANING' : 'WORD';
  document.getElementById('study-card-word').textContent = studyFlipped ? card.translation : card.word;
  document.getElementById('study-card-hint').textContent = studyFlipped ? 'Choose whether you know this word' : 'Tap the card to reveal the meaning';
  document.getElementById('study-actions').hidden = !studyFlipped;
  document.getElementById('study-card').classList.toggle('is-flipped', studyFlipped);
}

function answerStudyCard(knewIt) {
  if (!studyFlipped || !studyQueue.length) return;
  const current = studyQueue.shift();
  if (!knewIt) studyQueue.push(current);
  renderStudyCard();
}

function showStudyCompletion() {
  document.getElementById('study-card-label').textContent = 'COMPLETED';
  document.getElementById('study-card-word').textContent = 'Great job!';
  document.getElementById('study-card-hint').textContent = 'You have reviewed every word.';
  document.getElementById('study-progress').textContent = studyTotal + ' / ' + studyTotal;
  document.getElementById('study-remaining').textContent = 'You know all the vocabulary in this project!';
  document.getElementById('study-progress-fill').style.width = '100%';
  document.getElementById('study-actions').hidden = true;
  const card = document.getElementById('study-card');
  card.disabled = true;
  const oldButton = document.getElementById('study-restart-button');
  if (!oldButton) {
    const restart = document.createElement('button');
    restart.type = 'button';
    restart.id = 'study-restart-button';
    restart.className = 'primary-button study-restart-button';
    restart.textContent = '↻ Review Again';
    restart.addEventListener('click', () => {
      card.disabled = false;
      startFlashcardStudy();
    });
    document.getElementById('study-panel').appendChild(restart);
  }
  document.getElementById('study-restart-button').hidden = false;
}

function exitFlashcardStudy() {
  studyQueue = [];
  document.getElementById('study-panel').hidden = true;
  document.getElementById('project-vocabulary-area').hidden = false;
  document.getElementById('study-launch-panel').hidden = false;
  document.getElementById('study-card').disabled = false;
  const restart = document.getElementById('study-restart-button');
  if (restart) restart.hidden = true;
}

// ---------------- Helpers ----------------
function setMessage(id, message, type = '') {
  const element = document.getElementById(id);
  if (!element) return;
  element.textContent = message;
  element.className = 'inline-message' + (type ? ' ' + type : '');
}

function explainDatabaseError(error) {
  const message = error?.message || '';
  if (message.includes('does not exist') || message.includes('schema cache')) {
    return 'Database tables have not been created. Please run the SQL provided in the Supabase setup instructions.';
  }
  if (message.toLowerCase().includes('row-level security')) {
    return 'The database security policy rejected this request. Please check your SQL and RLS policies.';
  }
  return message || 'Something went wrong. Please try again.';
}
