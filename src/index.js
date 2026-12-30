/**
 * Teak Job Search & AI Resume Tailor Console - Client Application Logic
 */

// Separate Vercel backend URL (override with window.TEAK_AI_SERVER_URL if needed)
const PROD_BACKEND_URL = 'https://teak-ai-backend.vercel.app';
const _isLocalHost = ['localhost', '127.0.0.1'].includes(window.location.hostname);
const AI_SERVER_URL = (typeof window.TEAK_AI_SERVER_URL === 'string')
  ? window.TEAK_AI_SERVER_URL
  : (_isLocalHost ? 'http://localhost:5000' : PROD_BACKEND_URL);

function escapeHTML(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Initial Seed Jobs database
// Each job includes a careersUrl pointing to the company's real careers page
const SEED_JOBS = [
  {
    id: 1,
    title: "Software Engineer Intern",
    company: "Enterpret",
    location: "Bengaluru, India",
    ats: "greenhouse",
    matchScore: 92,
    type: "intern",
    qualifications: [
      "Pursuing a degree in Computer Science, Engineering, or related field from Tier 1 college",
      "Familiarity with web application development frameworks and modern database architectures",
      "Excellent communication skills and eagerness to pair-program with senior mentors"
    ],
    desired: [
      "Experience with AWS and serverless architectures",
      "Interest in backend systems and scalable infrastructure",
      "Strong problem-solving and systems-thinking skills",
      "Prior hackathon participation or active open-source contribution profile"
    ],
    url: "https://boards.greenhouse.io/enterpret",
    careersUrl: "https://www.enterpret.com/careers"
  },
  {
    id: 2,
    title: "Full Stack Engineer",
    company: "Figma",
    location: "Remote, India",
    ats: "greenhouse",
    matchScore: 88,
    type: "fulltime",
    qualifications: [
      "Strong experience with React, TypeScript, and high-performance Node.js services",
      "Understanding of canvas architectures or WebGL is a huge plus",
      "Strong product sense and ability to design complex interactive user journeys"
    ],
    desired: [
      "Familiarity with collaborative multiplayer architectures (CRDTs / OT)",
      "Excellent visual design craftsmanship and attention to detail",
      "Experience optimizing client-side memory footprint and rendering speed"
    ],
    url: "https://boards.greenhouse.io/figma",
    careersUrl: "https://www.figma.com/careers"
  },
  {
    id: 3,
    title: "Senior Frontend Developer",
    company: "Vercel",
    location: "Remote",
    ats: "greenhouse",
    matchScore: 95,
    type: "fulltime",
    qualifications: [
      "Deep expertise in Next.js, React, and modern web deployment pipelines",
      "Strong profile optimizing Core Web Vitals (LCP, FID, CLS)",
      "5+ years of production experience scaling web applications"
    ],
    desired: [
      "Experience writing Rust-based tooling (SWC, Turbopack) is an advantage",
      "Exceptional communication skills for a globally distributed developer community",
      "Passion for building Developer Tools and UI kits"
    ],
    url: "https://boards.greenhouse.io/vercel",
    careersUrl: "https://vercel.com/careers"
  },
  {
    id: 4,
    title: "Security Analyst",
    company: "Cred",
    location: "Bengaluru",
    ats: "lever",
    matchScore: 84,
    type: "fulltime",
    qualifications: [
      "Experience implementing zero-trust network frameworks and microservice boundaries",
      "Deep understanding of OWASP Top 10 vulnerabilities and modern mitigation strategies",
      "Familiarity with compliance structures (SOC2, ISO 27001)"
    ],
    desired: [
      "Prior experience in fintech or secure payment gateway architectures",
      "Experience conducting automated penetration testing pipelines",
      "Strong analytical mind with quick incident-response execution"
    ],
    url: "https://jobs.lever.co/cred",
    careersUrl: "https://careers.cred.club"
  },
  {
    id: 5,
    title: "Backend Engineer",
    company: "Razorpay",
    location: "Bengaluru, India",
    ats: "greenhouse",
    matchScore: 91,
    type: "fulltime",
    qualifications: [
      "Proficiency in Go, Java, or Python for building high-throughput payment services",
      "Strong understanding of distributed systems and microservice patterns",
      "Experience with SQL/NoSQL databases at scale"
    ],
    desired: [
      "Familiarity with PCI-DSS compliance and payment gateway integrations",
      "Experience with event-driven architectures (Kafka, RabbitMQ)",
      "Prior fintech experience is a strong plus"
    ],
    url: "https://boards.greenhouse.io/razorpay",
    careersUrl: "https://razorpay.com/jobs"
  },
  {
    id: 6,
    title: "Platform Engineer",
    company: "Stripe",
    location: "Remote, India",
    ats: "greenhouse",
    matchScore: 96,
    type: "fulltime",
    qualifications: [
      "Strong experience building platform tools and developer-facing APIs",
      "Proficiency in Ruby, Go, or Java",
      "Deep understanding of cloud-native infrastructure and CI/CD"
    ],
    desired: [
      "Outstanding distributed systems design experience",
      "Passion for developer experience and API ergonomics",
      "Experience with financial infrastructure at scale"
    ],
    url: "https://boards.greenhouse.io/stripe",
    careersUrl: "https://stripe.com/jobs"
  },
  {
    id: 7,
    title: "Frontend Engineer Intern",
    company: "Notion",
    location: "Remote",
    ats: "greenhouse",
    matchScore: 89,
    type: "intern",
    qualifications: [
      "Pursuing BS/MS in Computer Science or equivalent",
      "Strong JavaScript/TypeScript and React fundamentals",
      "Passion for building productivity tools and knowledge management"
    ],
    desired: [
      "Experience with rich text editors or block-based UIs",
      "Interest in collaborative real-time applications",
      "Portfolio of personal projects demonstrating product thinking"
    ],
    url: "https://boards.greenhouse.io/notion",
    careersUrl: "https://www.notion.com/careers"
  },
  {
    id: 8,
    title: "Software Development Engineer",
    company: "Freshworks",
    location: "Bengaluru, India",
    ats: "greenhouse",
    matchScore: 87,
    type: "fulltime",
    qualifications: [
      "2+ years experience in full-stack web development",
      "Strong proficiency in Ruby on Rails or Node.js backend",
      "Experience with React or Angular frontend frameworks"
    ],
    desired: [
      "Experience building SaaS products at scale",
      "Familiarity with AWS/GCP cloud services",
      "Strong communication and collaboration skills"
    ],
    url: "https://boards.greenhouse.io/freshworks",
    careersUrl: "https://www.freshworks.com/company/careers"
  },
  {
    id: 9,
    title: "Mobile Engineer",
    company: "Swiggy",
    location: "Bengaluru, India",
    ats: "lever",
    matchScore: 83,
    type: "fulltime",
    qualifications: [
      "Strong experience in React Native or Flutter for cross-platform mobile apps",
      "Deep understanding of mobile performance optimization",
      "Experience with RESTful APIs and real-time data synchronization"
    ],
    desired: [
      "Knowledge of geolocation services and map integrations",
      "Experience with high-traffic consumer applications",
      "Familiarity with CI/CD for mobile release pipelines"
    ],
    url: "https://jobs.lever.co/swiggy",
    careersUrl: "https://careers.swiggy.com"
  },
  {
    id: 10,
    title: "DevOps Engineer",
    company: "Postman",
    location: "Bengaluru, India",
    ats: "greenhouse",
    matchScore: 86,
    type: "fulltime",
    qualifications: [
      "Strong experience with Kubernetes, Docker, and container orchestration",
      "Proficiency in Infrastructure as Code (Terraform, Pulumi)",
      "Experience with CI/CD pipelines and GitOps workflows"
    ],
    desired: [
      "Familiarity with monitoring stacks (Prometheus, Grafana, Datadog)",
      "Experience with multi-cloud deployments (AWS, GCP)",
      "Strong scripting skills in Python or Bash"
    ],
    url: "https://boards.greenhouse.io/postman",
    careersUrl: "https://www.postman.com/company/careers"
  },
  {
    id: 11,
    title: "Data Engineer",
    company: "PhonePe",
    location: "Bengaluru, India",
    ats: "greenhouse",
    matchScore: 85,
    type: "fulltime",
    qualifications: [
      "Proficiency in Python, Spark, and SQL for large-scale data processing",
      "Experience with data warehousing and ETL pipeline design",
      "Strong understanding of data modeling and schema design"
    ],
    desired: [
      "Experience with real-time streaming (Kafka, Flink)",
      "Familiarity with UPI/payments data infrastructure",
      "Knowledge of data governance and quality frameworks"
    ],
    url: "https://boards.greenhouse.io/phonepe",
    careersUrl: "https://www.phonepe.com/careers"
  },
  {
    id: 12,
    title: "Software Engineer",
    company: "Coinbase",
    location: "Remote",
    ats: "greenhouse",
    matchScore: 90,
    type: "fulltime",
    qualifications: [
      "Strong experience in Go, Python, or Java for backend services",
      "Understanding of blockchain fundamentals and cryptographic principles",
      "Experience with high-availability distributed systems"
    ],
    desired: [
      "Prior experience in Web3 or cryptocurrency platforms",
      "Familiarity with smart contract development (Solidity)",
      "Passion for decentralized finance and open financial systems"
    ],
    url: "https://boards.greenhouse.io/coinbase",
    careersUrl: "https://www.coinbase.com/careers"
  }
];

// Recruiter contacts for Outreach panel
const RECRUITERS = [
  { id: 1, name: "Rohini Sen", role: "Lead Talent Scout", company: "Enterpret", email: "rohini@enterpret.com", linkedin: "linkedin.com/in/rohini-sen-enterpret" },
  { id: 2, name: "David Miller", role: "Engineering Recruiter", company: "Figma", email: "david.m@figma.com", linkedin: "linkedin.com/in/david-figma-recruit" },
  { id: 3, name: "Sarah Jenkins", role: "Director of Talent Acquisition", company: "Vercel", email: "jenkins@vercel.com", linkedin: "linkedin.com/in/sarahj-vercel" },
  { id: 4, name: "Amit Sharma", role: "Talent Operations", company: "Cred", email: "amit.sharma@cred.club", linkedin: "linkedin.com/in/amit-cred-careers" }
];

// Mock inbound emails
const EMAILS_DATABASE = [
  {
    id: 1,
    sender: "Rohini Sen (Enterpret)",
    email: "rohini@enterpret.com",
    subject: "Interview Invitation: Software Engineer Intern",
    preview: "Hi Harsha, thanks for applying. We loved your projects...",
    body: "Hi Harsha,\n\nThanks for applying to the Software Engineer Intern role at Enterpret! We reviewed your profile and projects, and we'd love to schedule a 45-minute technical conversation with one of our lead engineers.\n\nPlease let us know your availability over the next few days.\n\nBest,\nRohini Sen",
    ats: "Greenhouse"
  },
  {
    id: 2,
    sender: "Figma Careers",
    email: "no-reply@figma.com",
    subject: "Application Received: Full Stack Engineer",
    preview: "Thank you for submitting your resume. We are currently...",
    body: "Hi Harsha,\n\nThis is to confirm that we have successfully received your application for the Full Stack Engineer position at Figma.\n\nOur recruiting team is reviewing profiles on a rolling basis. If your qualifications match our needs, we will reach out directly with next steps.\n\nRegards,\nFigma Talent Team",
    ats: "Lever"
  }
];

let allJobs = [...SEED_JOBS];
let activeJobs = [...allJobs];
let currentJobIndex = 0;
let currentTailoringMode = 'normal';
let selectedContactId = 1;
let selectedEmailId = 1;
let chatHistory = JSON.parse(localStorage.getItem('teak_chat_history') || '[]');
let isChatSending = false;
let latestAIHealth = null;
let kanbanListenersBound = false;
let uploadedResume = null; // { resumeId, filename, pageCount, extractedText, editableBlocks, previews }
let uploadedResumePdfBase64 = localStorage.getItem('teak_resume_pdf_b64') || '';
let latestTailoredPdf = null; // { fileId, downloadUrl, downloadName, pdfBase64, changes, editableBlocks, originalPreviews, editedPreviews }
let latestCoverLetterText = "";

// Drag and drop tracking for Swipe cards
let isDragging = false;
let startX = 0;
let currentX = 0;

const MAX_SKIPPED_JOBS = 15;

// Kanban state loaded from localStorage or seeded
let pipeline = JSON.parse(localStorage.getItem('teak_pipeline')) || {
  saved: [SEED_JOBS[1]],
  applied: [SEED_JOBS[0]],
  interviewing: [],
  offer: []
};

// Skipped jobs list (capped at MAX_SKIPPED_JOBS most recent)
let skippedJobs = (JSON.parse(localStorage.getItem('teak_skipped_jobs') || '[]') || []).slice(0, MAX_SKIPPED_JOBS);

// Base Resume Text
let BASE_RESUME = localStorage.getItem('teak_base_resume') || `HARSHA VARDHAN
Bengaluru, India | harsh.v9019@gmail.com

EDUCATION:
BE in Computer Science, NHCE (CGPA: 8.9/10) | Expected 2027

SKILLS:
- Languages: JavaScript, Python, C++, SQL
- Technologies: React.js, Node.js, Express, MongoDB, Git, Tailwind CSS, REST APIs
- Specialties: Software engineering, Web development, Problem solving

PROJECTS:
1. Job Board Web Platform
- Developed a web app using Node.js and React to search jobs.
- Implemented user accounts and saved applications list.
2. AI Document Scanner
- Built a Python script utilizing OCR to parse certificates and catalog them.`;

// Application Initialisation
document.addEventListener("DOMContentLoaded", () => {
  // Set values from localStorage
  const groqInput = document.getElementById("groq-key-input");
  if (groqInput) groqInput.value = localStorage.getItem('teak_groq_key') || '';
  document.getElementById("mistral-key-input").value = localStorage.getItem('teak_mistral_key') || '';
  document.getElementById("hf-key-input").value = localStorage.getItem('teak_hf_key') || '';
  document.getElementById("prof-resume").value = BASE_RESUME;

  // Restore cached scraped jobs from localStorage first for instant display
  const savedScraped = JSON.parse(localStorage.getItem('teak_scraped_jobs') || '[]');
  if (Array.isArray(savedScraped) && savedScraped.length > 0) {
    mergeJobs(savedScraped, false);
  }

  // check active session
  const activeUser = JSON.parse(localStorage.getItem('teak_current_user'));
  if (activeUser) {
    loginUser(activeUser);
  } else {
    document.getElementById("auth-gateway").classList.remove("hidden");
  }

  // Dynamic sync
  renderJobCard();
  setupDragSwipe();
  renderKanban();
  renderSkippedJobs();
  renderOutreach();
  renderEmails();
  setupEventListeners();
  updateSearchFilters();
  setupNavigation();
  renderChatHistory();
  refreshAIHealth();
  loadCachedGreenhouseJobs();
  restoreUploadedResume();
});

let authMode = 'signin'; // 'signin' | 'signup' | 'forgot-email' | 'forgot-reset'
let pendingResetEmail = '';
let pendingResetCode = '';
let registeredUsers = JSON.parse(localStorage.getItem('teak_users')) || [
  { name: "Harsha Vardhan", email: "harsh.v9019@gmail.com", password: "password" }
];

function setAuthMode(mode) {
  authMode = mode;
  const usernameGroup = document.getElementById("username-group");
  const emailGroup = document.getElementById("auth-email-group");
  const passwordGroup = document.getElementById("auth-password-group");
  const forgotBtn = document.getElementById("auth-forgot-btn");
  const resetNotice = document.getElementById("auth-reset-notice");
  const resetCodeGroup = document.getElementById("auth-reset-code-group");
  const newPassGroup = document.getElementById("auth-new-password-group");
  const confirmPassGroup = document.getElementById("auth-confirm-password-group");
  const titleText = document.getElementById("auth-title-text");
  const subtitleText = document.getElementById("auth-subtitle-text");
  const submitBtn = document.getElementById("auth-submit-btn");
  const toggleBtn = document.getElementById("auth-toggle-btn");
  const switchText = document.getElementById("auth-switch-text");

  // Reset optional groups
  usernameGroup.style.display = "none";
  emailGroup.style.display = "flex";
  passwordGroup.style.display = "none";
  forgotBtn.style.display = "none";
  resetNotice.style.display = "none";
  resetCodeGroup.style.display = "none";
  newPassGroup.style.display = "none";
  confirmPassGroup.style.display = "none";

  if (mode === 'signup') {
    usernameGroup.style.display = "flex";
    passwordGroup.style.display = "flex";
    titleText.innerText = "Create an account";
    subtitleText.innerText = "Start automating your job applications";
    submitBtn.innerText = "Sign Up";
    switchText.innerText = "Already have an account?";
    toggleBtn.innerText = "Sign In";
  } else if (mode === 'forgot-email') {
    pendingResetEmail = '';
    pendingResetCode = '';
    titleText.innerText = "Reset password";
    subtitleText.innerText = "Enter your registered email to receive a reset code";
    submitBtn.innerText = "Send Reset Code";
    switchText.innerText = "Remember your password?";
    toggleBtn.innerText = "Back to Sign In";
  } else if (mode === 'forgot-reset') {
    emailGroup.style.display = "none";
    resetNotice.style.display = "block";
    resetNotice.innerText = `Reset code for ${pendingResetEmail}: ${pendingResetCode} (local demo mode — enter it below to set a new password)`;
    resetCodeGroup.style.display = "flex";
    newPassGroup.style.display = "flex";
    confirmPassGroup.style.display = "flex";
    titleText.innerText = "Set new password";
    subtitleText.innerText = "Verify your code and choose a new password";
    submitBtn.innerText = "Update Password";
    switchText.innerText = "Cancel reset?";
    toggleBtn.innerText = "Back to Sign In";
  } else {
    // signin
    passwordGroup.style.display = "flex";
    forgotBtn.style.display = "inline";
    titleText.innerText = "Welcome back";
    subtitleText.innerText = "Log in to your automated AI dashboard";
    submitBtn.innerText = "Sign In";
    switchText.innerText = "New to Teak?";
    toggleBtn.innerText = "Create an account";
  }
}

function toggleAuthMode() {
  if (authMode === 'signin') {
    setAuthMode('signup');
  } else {
    setAuthMode('signin');
  }
}

function handleAuthSubmit() {
  const emailInput = document.getElementById("auth-email").value.trim().toLowerCase();
  const passwordInput = document.getElementById("auth-password").value.trim();
  const nameInput = document.getElementById("auth-username").value.trim() || "Harsha Vardhan";

  if (authMode === 'forgot-email') {
    if (!emailInput) {
      showNotification("Please enter your registered email address.");
      return;
    }
    const existing = registeredUsers.find(u => u.email.toLowerCase() === emailInput);
    if (!existing) {
      showNotification("No account found with that email address.");
      return;
    }
    pendingResetEmail = existing.email;
    pendingResetCode = String(Math.floor(100000 + Math.random() * 900000));
    document.getElementById("auth-reset-code").value = "";
    document.getElementById("auth-new-password").value = "";
    document.getElementById("auth-confirm-password").value = "";
    setAuthMode('forgot-reset');
    showNotification(`Reset code generated: ${pendingResetCode}`);
    return;
  }

  if (authMode === 'forgot-reset') {
    const codeInput = document.getElementById("auth-reset-code").value.trim();
    const newPass = document.getElementById("auth-new-password").value.trim();
    const confirmPass = document.getElementById("auth-confirm-password").value.trim();

    if (!codeInput || !newPass || !confirmPass) {
      showNotification("Please fill in the verification code and new password.");
      return;
    }
    if (codeInput !== pendingResetCode) {
      showNotification("Invalid verification code. Please check and try again.");
      return;
    }
    if (newPass.length < 6) {
      showNotification("New password must be at least 6 characters.");
      return;
    }
    if (newPass !== confirmPass) {
      showNotification("Passwords do not match.");
      return;
    }

    const userIdx = registeredUsers.findIndex(u => u.email.toLowerCase() === pendingResetEmail.toLowerCase());
    if (userIdx === -1) {
      showNotification("Account not found. Please try again.");
      setAuthMode('forgot-email');
      return;
    }
    registeredUsers[userIdx].password = newPass;
    localStorage.setItem('teak_users', JSON.stringify(registeredUsers));

    document.getElementById("auth-email").value = pendingResetEmail;
    document.getElementById("auth-password").value = "";
    pendingResetEmail = '';
    pendingResetCode = '';
    setAuthMode('signin');
    showNotification("Password updated! Please sign in with your new password.");
    return;
  }

  if (!emailInput || !passwordInput) {
    showNotification("Please fill in all credentials!");
    return;
  }

  if (authMode === 'signup') {
    if (registeredUsers.some(u => u.email.toLowerCase() === emailInput)) {
      showNotification("Account with this email already exists!");
      return;
    }

    const newUser = { name: nameInput, email: emailInput, password: passwordInput };
    registeredUsers.push(newUser);
    localStorage.setItem('teak_users', JSON.stringify(registeredUsers));

    loginUser(newUser);
    showNotification("Account created successfully! 🌱");
  } else {
    const user = registeredUsers.find(u => u.email.toLowerCase() === emailInput);
    if (!user || user.password !== passwordInput) {
      showNotification("Invalid email or password!");
      return;
    }

    loginUser(user);
    showNotification("Welcome back!");
  }
}

function loginUser(user) {
  localStorage.setItem('teak_current_user', JSON.stringify(user));

  document.querySelector(".profile-name").innerText = user.name;
  document.querySelector(".profile-email").innerText = user.email;

  const initials = user.name.split(' ').map(n => n.charAt(0)).join('').toUpperCase().substring(0, 2);
  document.getElementById("user-avatar").innerText = initials || "US";

  document.getElementById("prof-name").value = user.name;
  document.getElementById("prof-email").value = user.email;

  document.getElementById("auth-gateway").classList.add("hidden");
}

function handleSignOut() {
  localStorage.removeItem('teak_current_user');
  document.getElementById("auth-gateway").classList.remove("hidden");

  document.getElementById("auth-email").value = "";
  document.getElementById("auth-password").value = "";
  document.getElementById("auth-username").value = "";
  setAuthMode('signin');

  showNotification("Signed out successfully.");
}

// Navigation Controller
function switchToSection(sectionId) {
  const map = {
    'section-jobs': 'nav-jobs',
    'section-chat': 'nav-chat',
    'section-applications': 'nav-applications',
    'section-outreach': 'nav-outreach',
    'section-emails': 'nav-emails',
    'section-profile': 'nav-profile',
  };
  Object.entries(map).forEach(([sec, nav]) => {
    const navEl = document.getElementById(nav);
    const secEl = document.getElementById(sec);
    if (navEl) navEl.classList.toggle('active', sec === sectionId);
    if (secEl) secEl.classList.toggle('active', sec === sectionId);
  });

  const fab = document.getElementById('fab-open-chat');
  if (fab) fab.style.display = sectionId === 'section-chat' ? 'none' : 'inline-flex';
}

function setupNavigation() {
  const navItems = [
    { btn: 'nav-jobs', section: 'section-jobs' },
    { btn: 'nav-chat', section: 'section-chat' },
    { btn: 'nav-applications', section: 'section-applications' },
    { btn: 'nav-outreach', section: 'section-outreach' },
    { btn: 'nav-emails', section: 'section-emails' },
    { btn: 'nav-profile', section: 'section-profile' }
  ];

  navItems.forEach(item => {
    const el = document.getElementById(item.btn);
    if (el) {
      el.addEventListener('click', () => {
        switchToSection(item.section);
        showNotification(`Switched to ${el.innerText.trim()} view`);
        if (item.section === 'section-chat') {
          const input = document.getElementById('chat-input');
          if (input) input.focus();
        }
      });
    }
  });
}

function mergeJobs(newJobs, prioritizeNew = true) {
  if (!Array.isArray(newJobs) || newJobs.length === 0) return 0;
  const existingUrls = new Set(allJobs.map(j => j.url));
  const uniqueIncoming = newJobs.filter(j => j && j.url && !existingUrls.has(j.url));
  if (uniqueIncoming.length === 0) return 0;

  allJobs = prioritizeNew ? [...uniqueIncoming, ...allJobs] : [...allJobs, ...uniqueIncoming];
  const liveOnly = allJobs.filter(j => j.source && j.source.startsWith('live-'));
  try {
    localStorage.setItem('teak_scraped_jobs', JSON.stringify(liveOnly.slice(0, 150)));
  } catch {
    // Ignore storage quota errors
  }
  return uniqueIncoming.length;
}

async function loadCachedGreenhouseJobs() {
  // Try Flask server cache first, then static data/greenhouse_jobs.json
  const urls = [`${AI_SERVER_URL}/api/jobs/cached`, 'data/greenhouse_jobs.json'];
  for (const url of urls) {
    try {
      const resp = await fetch(url);
      if (!resp.ok) continue;
      const payload = await resp.json();
      if (Array.isArray(payload.jobs) && payload.jobs.length > 0) {
        const added = mergeJobs(payload.jobs, true);
        updateSearchFilters();
        if (added > 0) {
          showNotification(`Loaded ${added} live Greenhouse/ATS jobs with direct apply links!`);
        }
        return;
      }
    } catch {
      // Try next source
    }
  }
}

// Render active card with stacking backdrops
function renderJobCard() {
  const cardContainer = document.getElementById("job-card");
  const emptyState = document.getElementById("empty-state");
  const back1 = document.querySelector(".stacked-card-back-1");
  const back2 = document.querySelector(".stacked-card-back-2");

  if (currentJobIndex >= activeJobs.length) {
    cardContainer.style.display = "none";
    emptyState.style.display = "flex";
    if (back1) back1.style.display = "none";
    if (back2) back2.style.display = "none";
    return;
  }

  cardContainer.style.display = "flex";
  emptyState.style.display = "none";
  if (back1) back1.style.display = "block";
  if (back2) back2.style.display = "block";

  const job = activeJobs[currentJobIndex];
  const isLive = Boolean(job.source && job.source.startsWith('live-'));
  const atsName = (job.ats || 'ats').toLowerCase();
  const applyLabel = atsName === 'greenhouse'
    ? 'Apply on Greenhouse ↗'
    : atsName === 'lever'
      ? 'Apply on Lever ↗'
      : 'Apply Now ↗';

  document.getElementById("company-logo-char").innerText = (job.company || '?').charAt(0).toUpperCase();
  document.getElementById("job-title-display").innerText = job.title;
  document.getElementById("company-name-display").innerText = job.company;
  document.getElementById("ats-badge").innerText = atsName;
  document.getElementById("match-score-display").innerText = `${job.matchScore}%`;

  const liveBadge = document.getElementById("job-live-badge");
  if (liveBadge) liveBadge.style.display = isLive ? 'inline-flex' : 'none';

  const metaDisplay = document.getElementById("job-meta-display");
  if (metaDisplay) {
    const datePart = job.posted_at ? ` • Updated ${job.posted_at.split('T')[0]}` : '';
    const deptPart = job.department ? ` • ${job.department}` : '';
    metaDisplay.innerText = `${job.location || 'See posting'}${deptPart}${datePart}`;
  }

  const applyBtn = document.getElementById("careers-link-btn");
  applyBtn.href = job.url || job.careersUrl || '#';
  applyBtn.innerText = applyLabel;

  const secondaryCareers = document.getElementById("company-careers-link");
  if (secondaryCareers) {
    if (job.careersUrl && job.careersUrl !== job.url) {
      secondaryCareers.href = job.careersUrl;
      secondaryCareers.style.display = 'inline-flex';
    } else {
      secondaryCareers.style.display = 'none';
    }
  }

  // Render Required Qualifications
  const reqContainer = document.getElementById("required-qualifications-list");
  reqContainer.innerHTML = "";
  job.qualifications.forEach(q => {
    const li = document.createElement("li");
    li.innerText = q;
    reqContainer.appendChild(li);
  });

  // Render Desired Qualifications
  const desContainer = document.getElementById("desired-qualifications-list");
  desContainer.innerHTML = "";
  job.desired.forEach(d => {
    const li = document.createElement("li");
    li.innerText = d;
    desContainer.appendChild(li);
  });

  // Dynamically update background stacking offset/scale
  cardContainer.style.transform = "none";
  cardContainer.style.opacity = "1";
}

// Drag swipe implementation for deck
function setupDragSwipe() {
  const card = document.getElementById("job-card");
  if (!card) return;

  const handleDragStart = (e) => {
    if (e.target.closest('button') || e.target.closest('a') || e.target.closest('textarea')) return;
    isDragging = true;
    startX = e.type === 'touchstart' ? e.touches[0].clientX : e.clientX;
    card.style.transition = "none";
  };

  const handleDragMove = (e) => {
    if (!isDragging) return;
    currentX = (e.type === 'touchmove' ? e.touches[0].clientX : e.clientX) - startX;

    // Rotate and scale on drag offset
    const rotation = currentX / 15;
    card.style.transform = `translateX(${currentX}px) rotate(${rotation}deg) scale(0.98)`;
  };

  const handleDragEnd = () => {
    if (!isDragging) return;
    isDragging = false;
    card.style.transition = "transform 0.3s ease, opacity 0.3s ease";

    if (currentX > 120) {
      // Right swipe = Apply
      performSwipe("apply");
    } else if (currentX < -120) {
      // Left swipe = Pass
      performSwipe("pass");
    } else {
      // Reset card position
      card.style.transform = "none";
    }
    currentX = 0;
  };

  card.addEventListener("mousedown", handleDragStart);
  document.addEventListener("mousemove", handleDragMove);
  document.addEventListener("mouseup", handleDragEnd);

  card.addEventListener("touchstart", handleDragStart, { passive: true });
  document.addEventListener("touchmove", handleDragMove, { passive: true });
  document.addEventListener("touchend", handleDragEnd);
}

// Swipe Actions Execution
function performSwipe(direction) {
  const card = document.getElementById("job-card");
  if (currentJobIndex >= activeJobs.length) return;
  const currentJob = activeJobs[currentJobIndex];

  if (direction === 'pass') {
    card.style.transform = "translateX(-200px) rotate(-15deg)";
    card.style.opacity = "0";
    addSkippedJob(currentJob);
    showNotification(`Job skipped (${skippedJobs.length}/${MAX_SKIPPED_JOBS})`);
  } else if (direction === 'apply') {
    card.style.transform = "translateX(200px) rotate(15deg)";
    card.style.opacity = "0";

    // Add to saved pipeline
    if (!pipeline.saved.some(j => j.id === currentJob.id)) {
      pipeline.saved.push(currentJob);
      savePipeline();
    }

    showNotification("Saved to Applications Grid! 👍");
    openAIPanel();
  } else if (direction === 'collapse') {
    card.style.transform = "scale(0.96)";
    setTimeout(() => {
      card.style.transform = "scale(1)";
    }, 150);
    openAIPanel();
    return;
  }

  setTimeout(() => {
    currentJobIndex++;
    renderJobCard();
  }, 250);
}

// Notification trigger
function showNotification(message) {
  const el = document.getElementById("toast-notification");
  el.innerText = message;
  el.classList.add("show");

  setTimeout(() => {
    el.classList.remove("show");
  }, 2000);
}

// Save pipeline state to local database cache
function savePipeline() {
  localStorage.setItem('teak_pipeline', JSON.stringify(pipeline));
  renderKanban();
}

function saveSkippedJobs() {
  skippedJobs = skippedJobs.slice(0, MAX_SKIPPED_JOBS);
  localStorage.setItem('teak_skipped_jobs', JSON.stringify(skippedJobs));
  renderSkippedJobs();
}

function addSkippedJob(job) {
  if (!job) return;
  const key = job.url || job.id;
  skippedJobs = skippedJobs.filter(j => (j.url || j.id) !== key);
  skippedJobs.unshift({ ...job, skippedAt: new Date().toISOString() });
  if (skippedJobs.length > MAX_SKIPPED_JOBS) {
    skippedJobs = skippedJobs.slice(0, MAX_SKIPPED_JOBS);
  }
  saveSkippedJobs();
}

function removeJobFromPipeline(lane, jobId) {
  const list = pipeline[lane];
  if (!Array.isArray(list)) return;
  const idx = list.findIndex(j => String(j.id) === String(jobId));
  if (idx === -1) return;
  const [removed] = list.splice(idx, 1);
  savePipeline();
  showNotification(`Removed "${removed.title}" from ${lane.toUpperCase()}`);
}

function restoreSkippedJob(jobId) {
  const idx = skippedJobs.findIndex(j => String(j.id) === String(jobId));
  if (idx === -1) return;
  const [job] = skippedJobs.splice(idx, 1);
  if (!pipeline.saved.some(j => String(j.id) === String(job.id))) {
    pipeline.saved.push(job);
    savePipeline();
  }
  saveSkippedJobs();
  showNotification(`Restored "${job.title}" to Saved Deck!`);
}

function removeSkippedJob(jobId) {
  const idx = skippedJobs.findIndex(j => String(j.id) === String(jobId));
  if (idx === -1) return;
  const [removed] = skippedJobs.splice(idx, 1);
  saveSkippedJobs();
  showNotification(`Deleted "${removed.title}" from skipped jobs`);
}

function renderSkippedJobs() {
  const grid = document.getElementById('skipped-jobs-grid');
  const badge = document.getElementById('badge-skipped');
  const clearBtn = document.getElementById('btn-clear-skipped');
  if (!grid || !badge) return;

  badge.innerText = `${skippedJobs.length} / ${MAX_SKIPPED_JOBS}`;
  if (clearBtn) clearBtn.style.display = skippedJobs.length > 0 ? 'inline-flex' : 'none';
  grid.innerHTML = '';

  if (skippedJobs.length === 0) {
    grid.innerHTML = `<div class="skipped-empty">No skipped jobs yet. Jobs you pass on in the deck will appear here (max ${MAX_SKIPPED_JOBS}).</div>`;
    return;
  }

  skippedJobs.forEach(job => {
    const card = document.createElement('div');
    card.className = 'kanban-card skipped-card';

    const atsName = (job.ats || 'ats').toLowerCase();
    const applyLabel = atsName === 'greenhouse'
      ? 'Apply on Greenhouse ↗'
      : atsName === 'lever'
        ? 'Apply on Lever ↗'
        : 'Apply Now ↗';
    const applyHref = job.url || job.careersUrl || '#';

    card.innerHTML = `
      <div class="kanban-card-top-row">
        <div class="kanban-card-title">${escapeHTML(job.title)}</div>
        <button type="button" class="kanban-remove-btn" title="Delete from skipped list" aria-label="Remove job">×</button>
      </div>
      <div class="kanban-card-company">${escapeHTML(job.company)} • <span style="font-size: 11px; text-transform: uppercase;">${escapeHTML(atsName)}</span></div>
      <div style="margin-top: 4px; margin-bottom: 8px;">
        <a href="${escapeHTML(applyHref)}" target="_blank" rel="noopener noreferrer" style="font-size: 11.5px; color: var(--color-accent); text-decoration: none; font-weight: 500;">${applyLabel}</a>
      </div>
      <div class="kanban-card-footer">
        <span style="font-size: 11px; color: var(--color-orange); font-weight:600;">${escapeHTML(job.matchScore)}% Match</span>
        <button type="button" class="btn-utility restore-btn" style="padding: 3px 8px; font-size: 10.5px;">Restore</button>
      </div>
    `;

    card.querySelector('.kanban-remove-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      removeSkippedJob(job.id);
    });
    card.querySelector('.restore-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      restoreSkippedJob(job.id);
    });

    grid.appendChild(card);
  });
}

// Render dynamic Kanban pipeline and hook up drag-n-drop API
function renderKanban() {
  const lanes = ['saved', 'applied', 'interviewing', 'offer'];

  lanes.forEach(lane => {
    const container = document.getElementById(`col-${lane}`);
    const badge = document.getElementById(`badge-${lane}`);
    if (!container) return;

    container.innerHTML = "";
    const list = pipeline[lane] || [];
    badge.innerText = list.length;

    list.forEach(job => {
      const card = document.createElement("div");
      card.className = "kanban-card";
      card.draggable = true;
      card.dataset.id = job.id;
      card.dataset.lane = lane;

      const atsName = (job.ats || 'ats').toLowerCase();
      const applyLabel = atsName === 'greenhouse'
        ? 'Apply on Greenhouse ↗'
        : atsName === 'lever'
          ? 'Apply on Lever ↗'
          : 'Apply Now ↗';
      const applyHref = job.url || job.careersUrl || '#';

      card.innerHTML = `
        <div class="kanban-card-top-row">
          <div class="kanban-card-title">${escapeHTML(job.title)}</div>
          <button type="button" class="kanban-remove-btn" title="Remove job from pipeline" aria-label="Remove job">×</button>
        </div>
        <div class="kanban-card-company">${escapeHTML(job.company)} • <span style="font-size: 11px; text-transform: uppercase;">${escapeHTML(job.ats)}</span>${job.source && job.source.startsWith('live-') ? ' • <span style="color: var(--color-accent); font-size: 10px; font-weight: 700;">LIVE</span>' : ''}</div>
        <div style="margin-top: 4px; margin-bottom: 8px;">
          <a href="${escapeHTML(applyHref)}" target="_blank" rel="noopener noreferrer" style="font-size: 11.5px; color: var(--color-accent); text-decoration: none; font-weight: 500;">${applyLabel}</a>
        </div>
        <div class="kanban-card-footer">
          <span style="font-size: 11px; color: var(--color-orange); font-weight:600;">${escapeHTML(job.matchScore)}% Match</span>
          <button class="btn-utility tailor-btn" style="padding: 2px 6px; font-size:10.5px;">Tailor</button>
        </div>
      `;

      card.querySelector('.kanban-remove-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        removeJobFromPipeline(lane, job.id);
      });

      card.querySelector('.tailor-btn').addEventListener('click', () => {
        triggerDirectAITailor(job.id);
      });

      // Drag/Drop hooks
      card.addEventListener("dragstart", (e) => {
        e.dataTransfer.setData("text/plain", JSON.stringify({ jobId: job.id, fromLane: lane }));
        card.style.opacity = "0.5";
      });

      card.addEventListener("dragend", () => {
        card.style.opacity = "1";
      });

      container.appendChild(card);
    });

    // Hook drop listener once per column
    if (!kanbanListenersBound) {
      const colParent = container.closest('.kanban-column');
      colParent.addEventListener("dragover", (e) => {
        e.preventDefault();
      });

      colParent.addEventListener("drop", (e) => {
        e.preventDefault();
        try {
          const { jobId, fromLane } = JSON.parse(e.dataTransfer.getData("text/plain"));
          const targetLane = colParent.dataset.status;

          if (fromLane !== targetLane) {
            const jobIdx = pipeline[fromLane].findIndex(j => j.id == jobId);
            if (jobIdx > -1) {
              const [job] = pipeline[fromLane].splice(jobIdx, 1);
              pipeline[targetLane].push(job);
              savePipeline();
              showNotification(`Job moved to ${targetLane.toUpperCase()}`);
            }
          }
        } catch (err) {
          console.error(err);
        }
      });
    }
  });
  kanbanListenersBound = true;
}

// Trigger AI Panel from Kanban item directly
window.triggerDirectAITailor = function (jobId) {
  const found = allJobs.find(j => j.id == jobId);
  if (found) {
    const mockIndex = activeJobs.findIndex(j => j.id == jobId);
    if (mockIndex > -1) currentJobIndex = mockIndex;
    openAIPanel();
  }
};

// Render Outreach lists
function renderOutreach() {
  const container = document.getElementById("contacts-list-container");
  if (!container) return;

  container.innerHTML = "";
  RECRUITERS.forEach(rec => {
    const el = document.createElement("div");
    el.className = `contact-item ${rec.id === selectedContactId ? 'active' : ''}`;
    el.innerHTML = `
      <div class="contact-name">${escapeHTML(rec.name)}</div>
      <div class="contact-role">${escapeHTML(rec.role)}</div>
      <div class="contact-company">${escapeHTML(rec.company)}</div>
    `;

    el.addEventListener("click", () => {
      selectedContactId = rec.id;
      renderOutreach();
      updateOutreachPanel();
    });

    container.appendChild(el);
  });

  updateOutreachPanel();
}

function updateOutreachPanel() {
  const rec = RECRUITERS.find(r => r.id === selectedContactId);
  if (!rec) return;

  document.getElementById("contact-detail-name").innerText = rec.name;
  document.getElementById("contact-detail-role").innerText = rec.role;
  document.getElementById("contact-detail-company").innerText = rec.company;
  document.getElementById("contact-avatar").innerText = rec.name.split(' ').map(n => n.charAt(0)).join('');
  document.getElementById("outreach-message-text").value = "";
}

// Render Emails sections
function renderEmails() {
  const container = document.getElementById("email-inbox-container");
  if (!container) return;

  container.innerHTML = "";
  EMAILS_DATABASE.forEach(mail => {
    const el = document.createElement("div");
    el.className = `email-item ${mail.id === selectedEmailId ? 'active' : ''}`;
    el.innerHTML = `
      <div class="email-sender">
        <span>${escapeHTML(mail.sender)}</span>
        <span style="font-size: 10px; color: var(--text-muted);">Today</span>
      </div>
      <div class="email-subject">${escapeHTML(mail.subject)}</div>
      <div class="email-preview">${escapeHTML(mail.preview)}</div>
    `;

    el.addEventListener("click", () => {
      selectedEmailId = mail.id;
      renderEmails();
      updateEmailPanel();
    });

    container.appendChild(el);
  });

  updateEmailPanel();
}

function updateEmailPanel() {
  const mail = EMAILS_DATABASE.find(m => m.id === selectedEmailId);
  if (!mail) return;

  document.getElementById("email-detail-subject").innerText = mail.subject;
  document.getElementById("email-detail-sender").innerText = mail.email;
  document.getElementById("email-detail-badge").innerText = mail.ats;
  document.getElementById("email-detail-body").innerText = mail.body;
  document.getElementById("email-reply-text").value = "";
}

// Search, query mapping, and Filter matrix calculations
function updateSearchFilters() {
  const titleQuery = document.getElementById("search-role-input").value.toLowerCase();
  const locQuery = document.getElementById("search-location-input").value.toLowerCase();

  const typeF = document.getElementById("filter-job-type").value;
  const atsF = document.getElementById("filter-ats").value;
  const scoreF = parseInt(document.getElementById("filter-match-score").value);
  const locTypeF = document.getElementById("filter-location-type").value;

  activeJobs = allJobs.filter(job => {
    const matchesTitle = (job.title || '').toLowerCase().includes(titleQuery) || (job.company || '').toLowerCase().includes(titleQuery);
    const matchesLocation = (job.location || '').toLowerCase().includes(locQuery);

    const matchesType = typeF === 'all' || job.type === typeF;
    const matchesAts = atsF === 'all' || job.ats === atsF;
    const matchesScore = job.matchScore >= scoreF;

    let matchesLocType = true;
    if (locTypeF === 'remote') {
      matchesLocType = (job.location || '').toLowerCase().includes('remote');
    } else if (locTypeF === 'bengaluru') {
      matchesLocType = (job.location || '').toLowerCase().includes('bengaluru') || (job.location || '').toLowerCase().includes('bangalore');
    }

    return matchesTitle && matchesLocation && matchesType && matchesAts && matchesScore && matchesLocType;
  });

  currentJobIndex = 0;
  renderJobCard();

  // Calculate filters active count
  let count = 0;
  if (typeF !== 'all') count++;
  if (atsF !== 'all') count++;
  if (scoreF > 50) count++;
  if (locTypeF !== 'all') count++;

  document.getElementById("filter-badge-count").innerText = count;
}

// Live Greenhouse & Lever Scraper Modal
function openScraperModal() {
  const overlay = document.getElementById("scraper-log-overlay");
  const logBody = document.getElementById("scraper-log-body");
  overlay.style.display = "flex";
  if (!logBody.innerHTML.trim()) {
    logBody.innerHTML = `<p class="terminal-line system">Choose your filters above and click "Start Live Scrape" to fetch real Greenhouse job postings with direct apply URLs.</p>`;
  }
}

async function runLiveScraper() {
  const logBody = document.getElementById("scraper-log-body");
  const btn = document.getElementById("run-live-scrape-btn");
  const ats = document.getElementById("scrape-ats-select").value;
  const location = document.getElementById("scrape-location-select").value;
  const days = parseInt(document.getElementById("scrape-days-select").value, 10);
  const role = document.getElementById("scrape-role-input").value.trim();

  logBody.innerHTML = "";
  const addLine = (text, type = "info", linkUrl = null, linkLabel = null) => {
    const p = document.createElement("p");
    p.className = `terminal-line ${type}`;
    p.innerText = `[${new Date().toLocaleTimeString()}] ${text}`;
    if (linkUrl) {
      const a = document.createElement("a");
      a.href = linkUrl;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.className = "terminal-link";
      a.innerText = ` ${linkLabel || linkUrl}`;
      p.appendChild(a);
    }
    logBody.appendChild(p);
    logBody.scrollTop = logBody.scrollHeight;
  };

  btn.disabled = true;
  btn.innerText = "Scraping...";
  addLine(`Connecting to live ${ats.toUpperCase()} APIs via ${AI_SERVER_URL}/api/scrape...`, "system");
  addLine(`Filters -> location: ${location}, days: ${days === 0 ? 'any' : days}${role ? `, role: "${role}"` : ''}`, "info");

  try {
    const resp = await fetch(`${AI_SERVER_URL}/api/scrape`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ats,
        location,
        days,
        role,
        limit_per_company: 6,
        max_companies: 25,
        resume: BASE_RESUME,
        save: true,
      }),
    });

    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }

    const data = await resp.json();
    if (!data.success) {
      throw new Error(data.error || 'Scrape failed');
    }

    const stats = data.stats || {};
    (stats.perCompany || []).forEach(c => {
      if (c.status === 'ok') {
        addLine(`${c.company} (${c.ats}): ${c.matched}/${c.total} matched`, c.matched > 0 ? "system" : "info");
      } else {
        addLine(`${c.company} (${c.ats}): skipped (${c.status})`, "warn");
      }
    });

    const jobs = data.jobs || [];
    addLine("========================================", "system");
    addLine(`Done! Scanned ${stats.scanned || 0} companies (${stats.succeeded || 0} OK). Matched ${jobs.length} live jobs.`, "system");

    if (jobs.length > 0) {
      const added = mergeJobs(jobs, true);
      updateSearchFilters();
      addLine(`Added ${added} new jobs to your deck (${allJobs.length} total available).`, "system");
      addLine("Sample direct apply links:", "info");
      jobs.slice(0, 5).forEach(j => {
        addLine(`• ${j.company} — ${j.title} (${j.location})`, "info", j.url, "Apply ↗");
      });
      showNotification(`Scraped ${jobs.length} real Greenhouse/ATS jobs! (${added} new)`);
    } else {
      addLine("No jobs matched these filters. Try setting Location to 'All Locations' or Date to 'Last 90 days' / 'Any date'.", "warn");
      showNotification("No matching jobs found. Try loosening the filters.");
    }
  } catch (err) {
    addLine(`Live backend scrape unavailable: ${err.message}`, "error");
    addLine("Trying local cached snapshot (data/greenhouse_jobs.json)...", "warn");
    try {
      const cachedResp = await fetch('data/greenhouse_jobs.json');
      if (!cachedResp.ok) throw new Error('No cached file found');
      const cached = await cachedResp.json();
      const jobs = cached.jobs || [];
      if (jobs.length > 0) {
        const added = mergeJobs(jobs, true);
        updateSearchFilters();
        addLine(`Loaded ${jobs.length} cached real Greenhouse jobs (${added} new).`, "system");
        showNotification(`Loaded ${jobs.length} cached Greenhouse jobs!`);
      } else {
        throw new Error('Cached file is empty');
      }
    } catch {
      addLine("Start the AI server (`python server/ai_server.py`) for live in-app scraping, or run `npm run scrape` in your terminal to generate data/greenhouse_jobs.json.", "warn");
      showNotification("Start server/ai_server.py or run npm run scrape");
    }
  } finally {
    btn.disabled = false;
    btn.innerText = "Start Live Scrape";
  }
}

// ============================================================
//  PDF Resume Upload, ATS Analysis & Format-Preserving Editor
// ============================================================

function switchComparisonTab(tabName) {
  const tabs = {
    opt: { btn: 'tab-opt', pane: 'tab-optimized-content' },
    orig: { btn: 'tab-orig', pane: 'tab-original-content' },
    diff: { btn: 'tab-diff', pane: 'tab-diff-content' },
    edit: { btn: 'tab-edit', pane: 'tab-edit-content' },
  };
  Object.entries(tabs).forEach(([key, cfg]) => {
    const b = document.getElementById(cfg.btn);
    const p = document.getElementById(cfg.pane);
    if (b) b.classList.toggle('active', key === tabName);
    if (p) p.style.display = key === tabName ? 'flex' : 'none';
  });
}

function renderPdfImages(containerId, previews, emptyText) {
  const el = document.getElementById(containerId);
  if (!el) return;
  if (!Array.isArray(previews) || previews.length === 0) {
    el.innerHTML = `<div class="pdf-empty-hint">${escapeHTML(emptyText)}</div>`;
    return;
  }
  el.innerHTML = previews
    .map((src, i) => `<img src="${src}" alt="Resume page ${i + 1}" class="pdf-preview-img" />`)
    .join('');
}

function renderDiffChanges(changes) {
  const el = document.getElementById('tab-diff-content');
  if (!el) return;
  if (!Array.isArray(changes) || changes.length === 0) {
    el.innerHTML = `<div class="pdf-empty-hint">No text blocks were changed yet. Try clicking "Optimize PDF (Keep Formatting)" or edit a block manually under "Edit Blocks".</div>`;
    return;
  }
  el.innerHTML = changes
    .map(c => `
      <div class="pdf-diff-item">
        <div class="pdf-diff-meta">
          <span class="badge-ats">${escapeHTML(c.section || 'content')}</span>
          <span>font ${escapeHTML(c.fontSizeUsed)}pt</span>
        </div>
        <div class="pdf-diff-before">${escapeHTML(c.before)}</div>
        <div class="pdf-diff-after">${escapeHTML(c.after)}</div>
      </div>
    `)
    .join('');
}

function renderEditableBlocks(blocks) {
  const el = document.getElementById('tab-edit-content');
  if (!el) return;
  if (!Array.isArray(blocks) || blocks.length === 0) {
    el.innerHTML = `<div class="pdf-empty-hint">Upload a text-based PDF resume to inspect and edit sections directly inside your original template.</div>`;
    return;
  }

  const listHtml = blocks
    .map(b => `
      <div class="pdf-block-editor" data-block-id="${escapeHTML(b.id)}">
        <div class="pdf-block-header">
          <span class="badge-ats">${escapeHTML(b.section || 'body')}</span>
          <span class="pdf-char-count" data-max="${b.maxChars}">${(b.text || '').length} / ${b.maxChars} chars</span>
        </div>
        <textarea class="pdf-block-textarea" data-block-id="${escapeHTML(b.id)}" rows="2">${escapeHTML(b.text || '')}</textarea>
      </div>
    `)
    .join('');

  el.innerHTML = `
    <div class="pdf-blocks-toolbar">
      <span style="font-size: 11px; color: var(--text-secondary);">Edit any content block below — template, fonts, colors &amp; lines stay identical.</span>
      <button type="button" class="btn-utility primary" id="apply-manual-blocks-btn" style="padding: 5px 10px; font-size: 11px;">Apply &amp; Re-render PDF</button>
    </div>
    <div class="pdf-blocks-list">${listHtml}</div>
  `;

  el.querySelectorAll('.pdf-block-textarea').forEach(ta => {
    ta.addEventListener('input', () => {
      const counter = ta.closest('.pdf-block-editor').querySelector('.pdf-char-count');
      const max = parseInt(counter.dataset.max, 10) || 120;
      counter.innerText = `${ta.value.length} / ${max} chars`;
      counter.classList.toggle('over-limit', ta.value.length > max);
    });
  });

  const applyBtn = document.getElementById('apply-manual-blocks-btn');
  if (applyBtn) {
    applyBtn.addEventListener('click', () => {
      const manualEdits = {};
      el.querySelectorAll('.pdf-block-textarea').forEach(ta => {
        manualEdits[ta.dataset.blockId] = ta.value;
      });
      startResumeTailoring(manualEdits);
    });
  }
}

function updateUploadedResumeUI() {
  const dropzone = document.getElementById('resume-pdf-dropzone');
  const card = document.getElementById('pdf-uploaded-card');
  const nameEl = document.getElementById('pdf-file-name');
  const metaEl = document.getElementById('pdf-file-meta');
  const profStatus = document.getElementById('profile-pdf-status');

  if (uploadedResume) {
    if (dropzone) dropzone.style.display = 'none';
    if (card) card.style.display = 'flex';
    if (nameEl) nameEl.innerText = uploadedResume.filename;
    if (metaEl) {
      metaEl.innerText = `${uploadedResume.pageCount} page${uploadedResume.pageCount > 1 ? 's' : ''} • ${uploadedResume.editableCount || 0} editable blocks • template ready`;
    }
    if (profStatus) {
      profStatus.innerText = `✓ ${uploadedResume.filename} (${uploadedResume.pageCount}p)`;
    }
    renderPdfImages('tab-original-content', uploadedResume.previews, 'Upload a PDF resume to preview your original template.');
    renderEditableBlocks(latestTailoredPdf?.editableBlocks || uploadedResume.editableBlocks || []);
  } else {
    if (dropzone) dropzone.style.display = 'flex';
    if (card) card.style.display = 'none';
    if (profStatus) profStatus.innerText = 'No PDF uploaded yet';
    renderPdfImages('tab-original-content', [], 'Upload a PDF resume to preview your original template here.');
    renderEditableBlocks([]);
  }
}

function renderAtsResults(ats, beforeScore = null) {
  const score = ats?.score ?? 0;
  animateATSScore(score);

  const deltaEl = document.getElementById('ats-score-delta');
  if (deltaEl) {
    if (beforeScore !== null && score !== beforeScore) {
      const diff = score - beforeScore;
      const sign = diff > 0 ? '+' : '';
      deltaEl.innerText = `Before: ${beforeScore}% → After: ${score}% (${sign}${diff}% ATS match)`;
    } else if (ats?.totalKeywords > 0) {
      deltaEl.innerText = `${(ats.matched || []).length}/${ats.totalKeywords} target skills matched (no fake skills added)`;
    } else {
      deltaEl.innerText = 'Calculated relative to job credentials';
    }
  }

  const breakdownEl = document.getElementById('ats-breakdown-row');
  if (breakdownEl) {
    const b = ats?.breakdown;
    if (b) {
      breakdownEl.style.display = 'flex';
      breakdownEl.innerHTML = [
        `Skills ${b.skills}%`,
        `Role Fit ${b.roleAlignment}%`,
        `Structure ${b.structure}%`,
        `Impact ${b.impact}%`,
      ].map(label => `<span class="ats-breakdown-pill">${escapeHTML(label)}</span>`).join('');
    } else {
      breakdownEl.style.display = 'none';
    }
  }

  const wrapper = document.getElementById('keyword-gap-wrapper');
  const chips = document.getElementById('keyword-chips-container');
  if (!wrapper || !chips) return;

  wrapper.style.display = 'flex';
  chips.innerHTML = '';

  (ats?.matched || []).slice(0, 6).forEach(kw => {
    const chip = document.createElement('span');
    chip.className = 'keyword-chip matched';
    chip.innerText = `✓ ${kw}`;
    chips.appendChild(chip);
  });

  (ats?.missing || []).slice(0, 6).forEach(kw => {
    const chip = document.createElement('span');
    chip.className = 'keyword-chip missing';
    chip.innerText = `✗ ${kw}`;
    chips.appendChild(chip);
  });
}

async function analyzeActiveJobATS() {
  const job = activeJobs[currentJobIndex] || allJobs[0];
  if (!job) return;
  try {
    const resp = await fetch(`${AI_SERVER_URL}/api/resume/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        resumeId: uploadedResume?.resumeId || null,
        resumeText: uploadedResume ? '' : BASE_RESUME,
        job: {
          title: job.title,
          company: job.company,
          qualifications: job.qualifications,
          desired: job.desired,
          summary: job.summary || '',
        },
      }),
    });
    if (!resp.ok) throw new Error('offline');
    const data = await resp.json();
    if (data.success && data.ats) {
      renderAtsResults(data.ats);
      return;
    }
  } catch {
    animateATSScore(job.matchScore || 75);
  }
}

async function handleResumePdfUpload(file) {
  if (!file) return;
  if (!file.name.toLowerCase().endsWith('.pdf')) {
    showNotification('Please select a valid .pdf resume file.');
    return;
  }

  const dropzone = document.getElementById('resume-pdf-dropzone');
  if (dropzone) dropzone.classList.add('uploading');
  showNotification(`Uploading & parsing ${file.name}...`);

  const formData = new FormData();
  formData.append('file', file);

  // Cache raw PDF bytes as base64 for stateless Vercel serverless editing
  let pdfB64Promise = null;
  if (file.size <= 2_500_000) {
    pdfB64Promise = new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });
  }

  try {
    const resp = await fetch(`${AI_SERVER_URL}/api/resume/upload`, {
      method: 'POST',
      body: formData,
    });
    const data = await resp.json();
    if (!resp.ok || !data.success) {
      throw new Error(data.error || `Upload failed (${resp.status})`);
    }

    uploadedResume = data;
    latestTailoredPdf = null;
    BASE_RESUME = data.extractedText || BASE_RESUME;
    localStorage.setItem('teak_resume_id', data.resumeId);
    localStorage.setItem('teak_base_resume', BASE_RESUME);

    if (pdfB64Promise) {
      uploadedResumePdfBase64 = await pdfB64Promise;
      try {
        if (uploadedResumePdfBase64) localStorage.setItem('teak_resume_pdf_b64', uploadedResumePdfBase64);
      } catch {
        // Ignore storage quota errors; kept in memory for this session
      }
    }

    const profTextarea = document.getElementById('prof-resume');
    if (profTextarea) profTextarea.value = BASE_RESUME;

    updateUploadedResumeUI();
    renderPdfImages('tab-optimized-content', data.previews, 'Preview will appear after optimization.');
    renderDiffChanges([]);
    switchComparisonTab('orig');
    await analyzeActiveJobATS();
    showNotification(`Uploaded ${data.filename} (${data.editableCount} editable blocks ready)!`);
  } catch (err) {
    showNotification(`PDF upload failed: ${err.message}`);
  } finally {
    if (dropzone) dropzone.classList.remove('uploading');
  }
}

async function restoreUploadedResume() {
  const savedId = localStorage.getItem('teak_resume_id');
  if (!savedId) return;
  try {
    const resp = await fetch(`${AI_SERVER_URL}/api/resume/${encodeURIComponent(savedId)}`);
    if (!resp.ok) {
      localStorage.removeItem('teak_resume_id');
      return;
    }
    const data = await resp.json();
    if (data.success) {
      uploadedResume = data;
      BASE_RESUME = data.extractedText || BASE_RESUME;
      updateUploadedResumeUI();
    }
  } catch {
    // Backend may not be running yet; ignore quietly
  }
}

function clearUploadedResume() {
  uploadedResume = null;
  uploadedResumePdfBase64 = '';
  latestTailoredPdf = null;
  localStorage.removeItem('teak_resume_id');
  localStorage.removeItem('teak_resume_pdf_b64');
  updateUploadedResumeUI();
  renderPdfImages('tab-optimized-content', [], 'Click "Optimize PDF (Keep Formatting)" to preview your edited PDF.');
  renderDiffChanges([]);
  showNotification('Removed uploaded PDF resume.');
}

function updateTailorModeUI() {
  const btn = document.getElementById('trigger-tailor-btn');
  const dlBtn = document.getElementById('download-resume-btn');
  if (currentTailoringMode === 'heavy') {
    if (btn) btn.innerText = 'Generate Cover Letter';
    if (dlBtn) dlBtn.innerText = 'Download Cover Letter (.md)';
  } else {
    if (btn) btn.innerText = 'Optimize PDF (Keep Formatting)';
    if (dlBtn) dlBtn.innerText = 'Download Edited Resume (.pdf)';
  }
}

// AI Panel control matrix
function openAIPanel() {
  const panel = document.getElementById("ai-panel");
  panel.classList.add("open");

  const job = activeJobs[currentJobIndex] || allJobs[0] || SEED_JOBS[0];
  document.getElementById("target-job-label").innerText = `${job.title} at ${job.company}`;
  updateUploadedResumeUI();
  updateTailorModeUI();
  analyzeActiveJobATS();
}

function animateATSScore(targetScore) {
  const ringFill = document.getElementById("ats-score-circle");
  const scoreText = document.getElementById("ats-score-text");

  // Radial perimeter = 2 * PI * r = 2 * 3.14159 * 30 = 188.4
  const perimeter = 188.4;
  const offset = perimeter - (targetScore / 100) * perimeter;

  ringFill.style.strokeDashoffset = offset;

  // Count up text
  let count = 0;
  const countInterval = setInterval(() => {
    if (count >= targetScore) {
      clearInterval(countInterval);
      scoreText.innerText = `${targetScore}%`;
    } else {
      count++;
      scoreText.innerText = `${count}%`;
    }
  }, 10);
}

function closeAIPanel() {
  document.getElementById("ai-panel").classList.remove("open");
}

// ============================================================
//  AI Backend Integration — calls Python Flask server
// ============================================================

function getSavedApiKeys() {
  const keys = {};
  const groqKey = (localStorage.getItem('teak_groq_key') || '').trim();
  const mistralKey = (localStorage.getItem('teak_mistral_key') || '').trim();
  const hfKey = (localStorage.getItem('teak_hf_key') || '').trim();
  if (groqKey) keys.groq = groqKey;
  if (mistralKey) keys.mistral = mistralKey;
  if (hfKey) keys.huggingface = hfKey;
  return keys;
}

/**
 * Generic helper to call the Python AI backend.
 * @param {string} endpoint - e.g. '/api/tailor' or '/api/chat'
 * @param {object} payload  - JSON body to send
 * @returns {Promise<{text: string, provider: string, model?: string}>}
 */
async function callAIBackend(endpoint, payload) {
  const enrichedPayload = { ...payload, apiKeys: getSavedApiKeys() };
  const response = await fetch(`${AI_SERVER_URL}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(enrichedPayload),
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({ error: response.statusText }));
    throw new Error(errData.error || `Server error ${response.status}`);
  }

  const data = await response.json();
  if (!data.success) throw new Error(data.error || 'AI generation failed');
  return data;
}

/**
 * Check which AI providers are available on the backend.
 */
async function checkAIHealth() {
  try {
    const resp = await fetch(`${AI_SERVER_URL}/api/health`);
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  }
}

async function refreshAIHealth() {
  const chatDot = document.getElementById('chat-status-dot');
  const chatText = document.getElementById('chat-status-text');
  const profDot = document.getElementById('profile-status-dot');
  const profText = document.getElementById('profile-status-text');

  const health = await checkAIHealth();
  latestAIHealth = health;

  if (!health) {
    const offlineMsg = _isLocalHost
      ? 'AI server offline — run: python server/ai_server.py'
      : 'API route unavailable — deploy latest commit with /api/index.py to Vercel';
    if (chatDot) { chatDot.className = 'status-dot offline'; }
    if (chatText) { chatText.innerText = offlineMsg; }
    if (profDot) { profDot.className = 'status-dot offline'; }
    if (profText) { profText.innerText = offlineMsg; }
    return;
  }

  const p = health.providers || {};
  const m = health.models || {};
  const parts = [];
  if (p.groq) parts.push(`Groq (${m.groq})`);
  if (p.mistral) parts.push(`Mistral API (${m.mistral})`);
  if (p.huggingface) parts.push(`HF Mistral${p.hf_authenticated ? '' : ' (anon)'}`);
  if (p.ollama) parts.push(`Ollama (${(m.ollama_installed || []).length} models)`);
  const summary = parts.length > 0 ? `Online • ${parts.join(' · ')}` : 'Online • No providers ready';

  if (chatDot) { chatDot.className = 'status-dot online'; }
  if (chatText) { chatText.innerText = summary; }
  if (profDot) { profDot.className = 'status-dot online'; }
  if (profText) { profText.innerText = summary; }

  populateModelOptions(health);
}

function populateModelOptions(health) {
  const providerSelect = document.getElementById('chat-provider-select');
  const modelSelect = document.getElementById('chat-model-select');
  if (!providerSelect || !modelSelect || !health) return;

  const provider = providerSelect.value;
  const models = health.models || {};
  const options = [];

  if (provider === 'groq') {
    const list = models.groq_presets || ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'];
    list.forEach(name => options.push({ value: name, label: `Groq: ${name}` }));
  } else if (provider === 'ollama') {
    const installed = models.ollama_installed || [];
    if (installed.length > 0) {
      installed.forEach(name => options.push({ value: name, label: `Ollama: ${name}` }));
    } else {
      options.push({ value: models.ollama || 'mistral', label: `Ollama: ${models.ollama || 'mistral'} (start ollama)` });
    }
  } else if (provider === 'mistral') {
    ['mistral-small-latest', 'mistral-medium-latest', 'mistral-large-latest', 'open-mistral-nemo'].forEach(name => {
      options.push({ value: name, label: `Mistral API: ${name}` });
    });
  } else if (provider === 'huggingface') {
    const list = new Set([...(models.huggingface_presets || []), models.huggingface].filter(Boolean));
    list.forEach(name => options.push({ value: name, label: name.split('/').pop() }));
  } else {
    // Auto mode: surface Groq + Mistral + Ollama choices
    (models.groq_presets || ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b']).forEach(name => {
      options.push({ value: name, label: `Groq: ${name}` });
    });
    (models.huggingface_presets || ['mistralai/NemoChonk-Nano-95B-A7B-Preview']).forEach(name => {
      options.push({ value: name, label: `Mistral HF: ${name.split('/').pop()}` });
    });
    const ollamaInstalled = models.ollama_installed || [];
    if (ollamaInstalled.length > 0) {
      ollamaInstalled.forEach(name => options.push({ value: name, label: `Ollama: ${name}` }));
    } else {
      options.push({ value: 'mistral', label: 'Ollama: mistral' });
    }
  }

  const prev = modelSelect.value;
  modelSelect.innerHTML = options
    .map(opt => `<option value="${escapeHTML(opt.value)}">${escapeHTML(opt.label)}</option>`)
    .join('');
  if (options.some(o => o.value === prev)) {
    modelSelect.value = prev;
  }
}

// ============================================================
//  AI Copilot Multi-turn LLM Chatbot
// ============================================================

function formatInlineMarkdown(escapedLine) {
  return escapedLine
    .replace(/`([^`]+)`/g, '<code class="chat-inline-code">$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" class="chat-link">$1 ↗</a>');
}

function renderMarkdownSafe(text) {
  const raw = String(text || '');
  const codeBlocks = [];
  const placeholderText = raw.replace(/```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g, (_, lang, code) => {
    const idx = codeBlocks.length;
    codeBlocks.push({ lang: escapeHTML(lang || 'code'), code: escapeHTML(code.replace(/\n$/, '')) });
    return `\u0000CODEBLOCK_${idx}\u0000`;
  });

  const escapedLines = escapeHTML(placeholderText).split('\n');
  const htmlParts = [];
  let inList = false;

  for (const line of escapedLines) {
    const trimmed = line.trim();
    const blockMatch = trimmed.match(/^\u0000CODEBLOCK_(\d+)\u0000$/);
    if (blockMatch) {
      if (inList) { htmlParts.push('</ul>'); inList = false; }
      const blk = codeBlocks[parseInt(blockMatch[1], 10)];
      htmlParts.push(
        `<div class="chat-code-block"><div class="chat-code-header"><span>${blk.lang}</span></div><pre><code>${blk.code}</code></pre></div>`
      );
      continue;
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      if (!inList) { htmlParts.push('<ul class="chat-list">'); inList = true; }
      htmlParts.push(`<li>${formatInlineMarkdown(trimmed.replace(/^[-*•]\s+/, ''))}</li>`);
      continue;
    }

    if (inList) { htmlParts.push('</ul>'); inList = false; }

    // Strip any dashed/horizontal divider lines so outputs stay clean with headings & subheadings
    if (/^(?:[-_*─═=~]\s*){3,}$/.test(trimmed)) {
      continue;
    }

    if (/^####\s+/.test(trimmed)) {
      htmlParts.push(`<h5 class="chat-h5">${formatInlineMarkdown(trimmed.replace(/^####\s+/, ''))}</h5>`);
    } else if (/^###\s+/.test(trimmed)) {
      htmlParts.push(`<h4 class="chat-h4">${formatInlineMarkdown(trimmed.replace(/^###\s+/, ''))}</h4>`);
    } else if (/^##\s+/.test(trimmed)) {
      htmlParts.push(`<h3 class="chat-h3">${formatInlineMarkdown(trimmed.replace(/^##\s+/, ''))}</h3>`);
    } else if (/^#\s+/.test(trimmed)) {
      htmlParts.push(`<h3 class="chat-h3">${formatInlineMarkdown(trimmed.replace(/^#\s+/, ''))}</h3>`);
    } else if (trimmed === '') {
      htmlParts.push('<div class="chat-spacer"></div>');
    } else {
      htmlParts.push(`<p>${formatInlineMarkdown(line)}</p>`);
    }
  }
  if (inList) htmlParts.push('</ul>');
  return htmlParts.join('');
}

function saveChatHistory() {
  try {
    localStorage.setItem('teak_chat_history', JSON.stringify(chatHistory.slice(-40)));
  } catch {
    // Ignore storage quota issues
  }
}

function renderChatHistory() {
  const container = document.getElementById('chat-messages');
  if (!container) return;

  container.innerHTML = '';
  if (chatHistory.length === 0) {
    const welcome = document.createElement('div');
    welcome.className = 'chat-welcome';
    welcome.innerHTML = `
      <div class="chat-welcome-icon">✦</div>
      <h3>Meet Teak AI Copilot</h3>
      <p>A full multi-turn LLM assistant powered by <strong>Mistral</strong> and <strong>Ollama</strong>. Not a canned Q&amp;A bot — ask follow-ups, brainstorm, debug code, practice mock interviews, review your resume against live Greenhouse jobs, or explore any topic.</p>
    `;
    container.appendChild(welcome);
    return;
  }

  chatHistory.forEach((msg, index) => {
    const row = document.createElement('div');
    row.className = `chat-bubble-row ${msg.role}`;

    const avatar = document.createElement('div');
    avatar.className = `chat-msg-avatar ${msg.role}`;
    avatar.innerText = msg.role === 'user' ? 'HV' : '✦';

    const bubbleWrap = document.createElement('div');
    bubbleWrap.className = 'chat-bubble-wrap';

    const bubble = document.createElement('div');
    bubble.className = `chat-bubble ${msg.role}${msg.isError ? ' error' : ''}`;
    if (msg.role === 'assistant' && !msg.isError) {
      bubble.innerHTML = renderMarkdownSafe(msg.content);
    } else {
      bubble.innerText = msg.content;
    }

    bubbleWrap.appendChild(bubble);

    if (msg.role === 'assistant') {
      const meta = document.createElement('div');
      meta.className = 'chat-msg-meta';
      const label = msg.isError
        ? 'Error'
        : `${msg.provider || 'llm'}${msg.model ? ` · ${msg.model}` : ''}${msg.fallbackUsed ? ' (fallback)' : ''}`;
      meta.innerHTML = `<span>${escapeHTML(label)}</span>`;

      if (!msg.isError) {
        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'chat-copy-btn';
        copyBtn.innerText = 'Copy';
        copyBtn.addEventListener('click', () => {
          navigator.clipboard.writeText(msg.content);
          showNotification('Response copied!');
        });
        meta.appendChild(copyBtn);
      } else if (index === chatHistory.length - 1) {
        const retryBtn = document.createElement('button');
        retryBtn.type = 'button';
        retryBtn.className = 'chat-copy-btn';
        retryBtn.innerText = 'Retry';
        retryBtn.addEventListener('click', () => {
          chatHistory.pop();
          const lastUser = chatHistory.pop();
          if (lastUser) sendChatMessage(lastUser.content);
        });
        meta.appendChild(retryBtn);
      }
      bubbleWrap.appendChild(meta);
    }

    row.appendChild(avatar);
    row.appendChild(bubbleWrap);
    container.appendChild(row);
  });

  container.scrollTop = container.scrollHeight;
}

function buildWorkspaceContext() {
  const includeToggle = document.getElementById('chat-include-context');
  if (!includeToggle || !includeToggle.checked) return null;

  const job = activeJobs[currentJobIndex] || allJobs[0];
  return {
    activeJob: job ? {
      title: job.title,
      company: job.company,
      location: job.location,
      ats: job.ats,
      url: job.url,
      matchScore: job.matchScore,
      qualifications: job.qualifications,
      desired: job.desired,
    } : null,
    baseResume: BASE_RESUME,
    pipelineSummary: {
      saved: (pipeline.saved || []).length,
      applied: (pipeline.applied || []).length,
      interviewing: (pipeline.interviewing || []).length,
      offer: (pipeline.offer || []).length,
    },
  };
}

async function sendChatMessage(rawText) {
  const text = String(rawText || '').trim();
  if (!text || isChatSending) return;

  const input = document.getElementById('chat-input');
  const sendBtn = document.getElementById('chat-send-btn');
  const providerSelect = document.getElementById('chat-provider-select');
  const modelSelect = document.getElementById('chat-model-select');

  isChatSending = true;
  if (input) {
    input.value = '';
    input.style.height = 'auto';
  }
  if (sendBtn) sendBtn.disabled = true;

  chatHistory.push({ role: 'user', content: text });
  saveChatHistory();
  renderChatHistory();

  // Append typing indicator
  const container = document.getElementById('chat-messages');
  const typingRow = document.createElement('div');
  typingRow.className = 'chat-bubble-row assistant typing-row';
  typingRow.innerHTML = `
    <div class="chat-msg-avatar assistant">✦</div>
    <div class="chat-bubble assistant"><span class="typing-dots"><span></span><span></span><span></span></span></div>
  `;
  container.appendChild(typingRow);
  container.scrollTop = container.scrollHeight;

  const provider = providerSelect ? providerSelect.value : 'auto';
  const model = modelSelect ? modelSelect.value : '';
  const outboundMessages = chatHistory
    .filter(m => !m.isError && (m.role === 'user' || m.role === 'assistant'))
    .map(m => ({ role: m.role, content: m.content }));

  try {
    const result = await callAIBackend('/api/chat', {
      messages: outboundMessages,
      provider,
      model,
      context: buildWorkspaceContext(),
      allowFallback: provider === 'auto',
    });

    chatHistory.push({
      role: 'assistant',
      content: result.text,
      provider: result.provider,
      model: result.model,
      fallbackUsed: result.fallbackUsed,
    });
  } catch (err) {
    const tips = _isLocalHost
      ? `Tips:\n• Start the Python backend: python server/ai_server.py\n• For local Ollama: run \`ollama serve\` and \`ollama pull mistral\`\n• For Mistral via Hugging Face or Mistral API: add your token in Profile & Keys or .env/secrets.env`
      : `Tips for Vercel:\n• Deploy the latest commit containing \`api/index.py\` and \`vercel.json\`\n• Add \`MISTRAL_API_KEY\` (from console.mistral.ai) or a funded \`HF_API_TOKEN\` in Vercel Project → Settings → Environment Variables, then redeploy\n• You can also paste a Mistral API key in Profile & Keys (stored only in your browser)`;
    chatHistory.push({
      role: 'assistant',
      isError: true,
      content: `Could not reach Mistral/Ollama LLM: ${err.message}\n\n${tips}`,
    });
  } finally {
    typingRow.remove();
    isChatSending = false;
    if (sendBtn) sendBtn.disabled = false;
    saveChatHistory();
    renderChatHistory();
  }
}

function askAIAboutActiveJob() {
  const job = activeJobs[currentJobIndex] || allJobs[0];
  switchToSection('section-chat');
  const ctxToggle = document.getElementById('chat-include-context');
  if (ctxToggle) ctxToggle.checked = true;
  if (job) {
    const input = document.getElementById('chat-input');
    input.value = `Analyze the "${job.title}" role at ${job.company} (${job.location}). Tell me how well my resume fits, what I should highlight, and give me 3 interview questions to prepare.`;
    input.focus();
  }
}

// Trigger tailor sequences — preserves uploaded PDF template in-place
async function startResumeTailoring(manualEdits = null) {
  const job = activeJobs[currentJobIndex] || allJobs[0] || SEED_JOBS[0];
  const consoleEl = document.getElementById("ai-console");
  const triggerBtn = document.getElementById("trigger-tailor-btn");

  consoleEl.innerHTML = "";
  const addConsoleLine = (text, type = "system") => {
    const p = document.createElement("p");
    p.className = `terminal-line ${type}`;
    p.innerText = text;
    consoleEl.appendChild(p);
    consoleEl.scrollTop = consoleEl.scrollHeight;
  };

  const isCoverLetter = currentTailoringMode === 'heavy' && !manualEdits;

  if (isCoverLetter) {
    addConsoleLine(`Generating tailored cover letter for ${job.title} at ${job.company}...`, "system");
    triggerBtn.disabled = true;
    try {
      const result = await callAIBackend('/api/tailor', {
        job: {
          title: job.title,
          company: job.company,
          qualifications: job.qualifications,
          desired: job.desired,
        },
        resumeId: uploadedResume?.resumeId || null,
        baseResume: BASE_RESUME,
        mode: 'cover_letter',
      });
      latestCoverLetterText = result.text;
      addConsoleLine(`✅ Cover letter ready via ${result.provider.toUpperCase()} (${result.model || ''})`, "system");
      const optPane = document.getElementById('tab-optimized-content');
      optPane.innerHTML = `<pre class="cover-letter-pre">${escapeHTML(result.text)}</pre>`;
      switchComparisonTab('opt');
      showNotification(`Cover letter generated via ${result.provider}!`);
    } catch (err) {
      addConsoleLine(`❌ ${err.message}`, "error");
      showNotification(`Cover letter generation failed: ${err.message}`);
    } finally {
      triggerBtn.disabled = false;
    }
    return;
  }

  // PDF Resume Optimization (Template Preserved)
  if (!uploadedResume || !uploadedResume.resumeId) {
    addConsoleLine("Please upload your PDF resume first using the upload box above.", "warn");
    showNotification("Upload a PDF resume first!");
    document.getElementById('resume-pdf-input').click();
    return;
  }

  triggerBtn.disabled = true;
  triggerBtn.innerText = manualEdits ? "Re-rendering PDF..." : "Optimizing PDF...";
  addConsoleLine(
    manualEdits
      ? `Applying your manual block edits inside "${uploadedResume.filename}" template...`
      : `Analyzing "${uploadedResume.filename}" against ${job.title} at ${job.company}...`,
    "system"
  );
  addConsoleLine("Preserving original PDF layout, fonts, colors, divider lines & graphics...", "info");

  try {
    const result = await callAIBackend('/api/resume/tailor-pdf', {
      resumeId: uploadedResume.resumeId,
      resumePdfBase64: uploadedResumePdfBase64 || undefined,
      resumeFilename: uploadedResume.filename,
      job: {
        title: job.title,
        company: job.company,
        qualifications: job.qualifications,
        desired: job.desired,
        summary: job.summary || '',
      },
      manualEdits: manualEdits || undefined,
    });

    latestTailoredPdf = result;

    if (result.llmWarning) {
      addConsoleLine(result.llmWarning, "warn");
    }
    if (result.statusMessage) {
      addConsoleLine(result.statusMessage, "system");
    }

    if (result.skippedAlreadyOptimal) {
      addConsoleLine(`✅ Original PDF preserved (${result.atsBefore.score}% ≥ 85% target).`, "system");
      showNotification(`Already ${result.atsBefore.score}% (≥ 85%) — original PDF kept unchanged!`);
    } else if (result.revertedRegression) {
      addConsoleLine(`🛡️ Original PDF preserved (${result.atsBefore.score}%).`, "system");
      showNotification(`Kept original PDF (${result.atsBefore.score}%) to prevent score drop.`);
    } else {
      addConsoleLine(
        `✅ Edited PDF ready via ${result.provider.toUpperCase()} (${result.changes.length} block${result.changes.length === 1 ? '' : 's'} updated).`,
        "system"
      );
      addConsoleLine(
        `ATS Score: ${result.atsBefore.score}% → ${result.atsAfter.score}%`,
        "system"
      );
      showNotification(`Template-preserved PDF ready! (${result.atsBefore.score}% → ${result.atsAfter.score}%)`);
    }

    renderAtsResults(result.atsAfter, result.atsBefore.score);
    renderPdfImages('tab-original-content', result.originalPreviews, 'No original preview.');
    renderPdfImages('tab-optimized-content', result.editedPreviews, 'No edited preview.');
    renderDiffChanges(result.changes);
    renderEditableBlocks(result.editableBlocks);
    switchComparisonTab('opt');
  } catch (err) {
    addConsoleLine(`❌ PDF tailoring failed: ${err.message}`, "error");
    showNotification(`PDF tailoring failed: ${err.message}`);
  } finally {
    triggerBtn.disabled = false;
    updateTailorModeUI();
  }
}

// Download edited PDF (or Cover Letter markdown)
async function downloadOptimizedResume() {
  if (currentTailoringMode === 'heavy') {
    if (!latestCoverLetterText) {
      showNotification("Generate a cover letter first!");
      return;
    }
    const blob = new Blob([latestCoverLetterText], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cover-letter.md';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showNotification("Cover letter downloaded!");
    return;
  }

  if (!latestTailoredPdf) {
    showNotification('Click "Optimize PDF (Keep Formatting)" first to create your edited PDF.');
    return;
  }

  const filename = latestTailoredPdf.downloadName || 'tailored-resume.pdf';

  // Prefer base64 payload so downloads always succeed on stateless Vercel instances
  if (latestTailoredPdf.pdfBase64) {
    try {
      const bin = atob(latestTailoredPdf.pdfBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showNotification(`Downloaded ${filename}!`);
      return;
    } catch {
      // Fall through to URL download
    }
  }

  const downloadHref = `${AI_SERVER_URL}${latestTailoredPdf.downloadUrl}?name=${encodeURIComponent(filename)}`;
  try {
    const resp = await fetch(downloadHref);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = latestTailoredPdf.downloadName || 'tailored-resume.pdf';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showNotification(`Downloaded ${a.download}!`);
  } catch (err) {
    showNotification(`Download failed: ${err.message}`);
  }
}

// Setup Event listeners
function setupEventListeners() {
  // Swipe controls
  document.getElementById("swipe-pass").addEventListener("click", () => performSwipe("pass"));
  document.getElementById("swipe-collapse").addEventListener("click", () => performSwipe("collapse"));
  document.getElementById("swipe-apply").addEventListener("click", () => performSwipe("apply"));

  // Search inputs
  document.getElementById("search-role-input").addEventListener("input", updateSearchFilters);
  document.getElementById("search-location-input").addEventListener("input", updateSearchFilters);

  // Scraper manual control
  document.getElementById("trigger-scraper-btn").addEventListener("click", openScraperModal);
  document.getElementById("run-live-scrape-btn").addEventListener("click", runLiveScraper);
  document.getElementById("close-scraper-btn").addEventListener("click", () => {
    document.getElementById("scraper-log-overlay").style.display = "none";
  });

  // Quick Apply top button opens current job's direct Greenhouse / ATS URL
  document.getElementById("quick-apply-top").addEventListener("click", () => {
    const job = activeJobs[currentJobIndex];
    if (!job) {
      showNotification("No active job selected.");
      return;
    }
    const targetUrl = job.url || job.careersUrl;
    if (targetUrl) {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
      showNotification(`Opened ${job.ats.toUpperCase()} apply page for ${job.company}!`);
    }
  });

  // Ask AI Copilot button on job card
  document.getElementById("ask-ai-job-btn").addEventListener("click", askAIAboutActiveJob);
  document.getElementById("fab-open-chat").addEventListener("click", () => switchToSection('section-chat'));

  // AI Copilot Chatbot listeners
  const chatForm = document.getElementById("chat-form");
  const chatInput = document.getElementById("chat-input");
  chatForm.addEventListener("submit", (e) => {
    e.preventDefault();
    sendChatMessage(chatInput.value);
  });

  chatInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendChatMessage(chatInput.value);
    }
  });

  chatInput.addEventListener("input", () => {
    chatInput.style.height = "auto";
    chatInput.style.height = `${Math.min(chatInput.scrollHeight, 140)}px`;
  });

  document.getElementById("chat-clear-btn").addEventListener("click", () => {
    chatHistory = [];
    saveChatHistory();
    renderChatHistory();
    showNotification("Started a new conversation.");
  });

  document.getElementById("chat-provider-select").addEventListener("change", () => {
    if (latestAIHealth) populateModelOptions(latestAIHealth);
  });

  document.querySelectorAll(".chat-chip").forEach(chip => {
    chip.addEventListener("click", () => {
      const prompt = chip.getAttribute("data-prompt");
      if (prompt) sendChatMessage(prompt);
    });
  });

  document.getElementById("btn-check-ai-health").addEventListener("click", async () => {
    await refreshAIHealth();
    showNotification(latestAIHealth ? "AI server connected!" : "AI server is offline.");
  });

  // AI Panel tabs & control triggers
  document.getElementById("close-ai-panel").addEventListener("click", closeAIPanel);
  document.getElementById("mode-normal").addEventListener("click", () => {
    currentTailoringMode = 'normal';
    document.getElementById("mode-normal").classList.add("active");
    document.getElementById("mode-heavy").classList.remove("active");
    updateTailorModeUI();
  });

  document.getElementById("mode-heavy").addEventListener("click", () => {
    currentTailoringMode = 'heavy';
    document.getElementById("mode-heavy").classList.add("active");
    document.getElementById("mode-normal").classList.remove("active");
    updateTailorModeUI();
  });

  document.getElementById("trigger-tailor-btn").addEventListener("click", () => startResumeTailoring(null));
  document.getElementById("download-resume-btn").addEventListener("click", downloadOptimizedResume);

  document.getElementById("tab-opt").addEventListener("click", () => switchComparisonTab('opt'));
  document.getElementById("tab-orig").addEventListener("click", () => switchComparisonTab('orig'));
  document.getElementById("tab-diff").addEventListener("click", () => switchComparisonTab('diff'));
  document.getElementById("tab-edit").addEventListener("click", () => switchComparisonTab('edit'));

  // PDF Resume upload (AI Panel dropzone + replace/remove)
  const pdfInput = document.getElementById("resume-pdf-input");
  const pdfDropzone = document.getElementById("resume-pdf-dropzone");
  pdfDropzone.addEventListener("click", () => pdfInput.click());
  pdfDropzone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pdfInput.click();
    }
  });
  pdfDropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    pdfDropzone.classList.add("drag-over");
  });
  pdfDropzone.addEventListener("dragleave", () => pdfDropzone.classList.remove("drag-over"));
  pdfDropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    pdfDropzone.classList.remove("drag-over");
    const file = e.dataTransfer?.files?.[0];
    if (file) handleResumePdfUpload(file);
  });
  pdfInput.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) handleResumePdfUpload(file);
    e.target.value = "";
  });
  document.getElementById("pdf-replace-btn").addEventListener("click", () => pdfInput.click());
  document.getElementById("pdf-remove-btn").addEventListener("click", clearUploadedResume);

  // Synced PDF Resume upload inside Profile & Keys
  const profPdfInput = document.getElementById("profile-pdf-input");
  document.getElementById("profile-pdf-upload-btn").addEventListener("click", () => profPdfInput.click());
  profPdfInput.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) handleResumePdfUpload(file);
    e.target.value = "";
  });

  // Profiles settings
  document.getElementById("btn-save-profile").addEventListener("click", () => {
    BASE_RESUME = document.getElementById("prof-resume").value;
    localStorage.setItem('teak_base_resume', BASE_RESUME);

    // Save profile metadata
    document.querySelector(".profile-name").innerText = document.getElementById("prof-name").value;
    document.querySelector(".profile-email").innerText = document.getElementById("prof-email").value;

    showNotification("Profile database cached! 🌱");
  });

  // API settings (Groq, Mistral & Hugging Face)
  document.getElementById("btn-save-api-key").addEventListener("click", () => {
    const groqInput = document.getElementById("groq-key-input");
    const groqKey = groqInput ? groqInput.value.trim() : '';
    const mistralKey = document.getElementById("mistral-key-input").value.trim();
    const hfKey = document.getElementById("hf-key-input").value.trim();
    if (groqKey) localStorage.setItem('teak_groq_key', groqKey);
    else localStorage.removeItem('teak_groq_key');
    if (mistralKey) localStorage.setItem('teak_mistral_key', mistralKey);
    else localStorage.removeItem('teak_mistral_key');
    if (hfKey) localStorage.setItem('teak_hf_key', hfKey);
    else localStorage.removeItem('teak_hf_key');
    showNotification("AI API keys saved locally!");
  });

  document.getElementById("btn-clear-api-key").addEventListener("click", () => {
    localStorage.removeItem('teak_groq_key');
    localStorage.removeItem('teak_mistral_key');
    localStorage.removeItem('teak_hf_key');
    const groqInput = document.getElementById("groq-key-input");
    if (groqInput) groqInput.value = "";
    document.getElementById("mistral-key-input").value = "";
    document.getElementById("hf-key-input").value = "";
    showNotification("API keys cleared.");
  });

  // Filter Modal Controls
  document.getElementById("open-filters-btn").addEventListener("click", () => {
    document.getElementById("filters-modal").classList.add("open");
  });

  document.getElementById("close-filters-btn-modal").addEventListener("click", () => {
    document.getElementById("filters-modal").classList.remove("open");
  });

  document.getElementById("filter-match-score").addEventListener("input", (e) => {
    document.getElementById("filter-match-score-val").innerText = `${e.target.value}%`;
  });

  document.getElementById("btn-reset-filters").addEventListener("click", () => {
    document.getElementById("filter-job-type").value = "all";
    document.getElementById("filter-ats").value = "all";
    document.getElementById("filter-match-score").value = "50";
    document.getElementById("filter-match-score-val").innerText = "50%";
    document.getElementById("filter-location-type").value = "all";
    updateSearchFilters();
    showNotification("Filters cleared.");
  });

  document.getElementById("btn-apply-filters").addEventListener("click", () => {
    updateSearchFilters();
    document.getElementById("filters-modal").classList.remove("open");
    showNotification("Search index filters applied.");
  });

  // Keyboard triggers
  document.addEventListener("keydown", (e) => {
    if (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA' || document.activeElement.tagName === 'SELECT') {
      return;
    }
    const jobsSectionActive = document.getElementById("section-jobs").classList.contains("active");
    if (!jobsSectionActive) return;

    if (e.key === "ArrowLeft") {
      performSwipe("pass");
    } else if (e.key === "ArrowRight") {
      performSwipe("apply");
    } else if (e.key === " ") {
      e.preventDefault();
      performSwipe("collapse");
    } else if (e.key === "c" || e.key === "C") {
      askAIAboutActiveJob();
    }
  });

  // Outreach triggers — routed through Python AI backend
  document.getElementById("btn-generate-outreach").addEventListener("click", async () => {
    const rec = RECRUITERS.find(r => r.id === selectedContactId);
    if (!rec) return;
    const txtArea = document.getElementById("outreach-message-text");
    txtArea.value = "Drafting outreach message via AI backend...";

    try {
      const result = await callAIBackend('/api/outreach', {
        recruiter: { name: rec.name, role: rec.role, company: rec.company },
      });
      txtArea.value = result.text;
      showNotification(`LinkedIn DM generated via ${result.provider}!`);
    } catch (err) {
      showNotification("AI backend unavailable. Using simulator template.");
      generateSimulatorOutreach(rec, txtArea);
    }
  });

  document.getElementById("btn-copy-outreach").addEventListener("click", () => {
    const txt = document.getElementById("outreach-message-text").value;
    if (txt) {
      navigator.clipboard.writeText(txt);
      showNotification("Outreach message copied to clipboard!");
    }
  });

  document.getElementById("btn-send-outreach").addEventListener("click", () => {
    const rec = RECRUITERS.find(r => r.id === selectedContactId);
    if (rec) {
      window.open(`https://${rec.linkedin}`, '_blank');
    }
  });

  // Email replies triggers — routed through Python AI backend
  document.getElementById("btn-generate-email-reply").addEventListener("click", async () => {
    const mail = EMAILS_DATABASE.find(m => m.id === selectedEmailId);
    if (!mail) return;
    const intent = document.getElementById("email-reply-intent").value;
    const txtArea = document.getElementById("email-reply-text");
    txtArea.value = "Drafting reply via AI backend...";

    try {
      const result = await callAIBackend('/api/email-reply', {
        email: { sender: mail.sender, body: mail.body, subject: mail.subject },
        intent,
      });
      txtArea.value = result.text;
      showNotification(`Email reply generated via ${result.provider}!`);
    } catch (err) {
      showNotification("AI backend unavailable. Using simulator template.");
      generateSimulatorReply(mail, intent, txtArea);
    }
  });

  document.getElementById("btn-copy-email-reply").addEventListener("click", () => {
    const txt = document.getElementById("email-reply-text").value;
    if (txt) {
      navigator.clipboard.writeText(txt);
      showNotification("Reply copied to clipboard!");
    }
  });

  // Auth gate setup
  document.getElementById("auth-submit-btn").addEventListener("click", handleAuthSubmit);
  document.getElementById("auth-toggle-btn").addEventListener("click", (e) => {
    e.preventDefault();
    toggleAuthMode();
  });
  document.getElementById("auth-forgot-btn").addEventListener("click", (e) => {
    e.preventDefault();
    setAuthMode('forgot-email');
  });
  document.getElementById("nav-logout").addEventListener("click", handleSignOut);

  const clearSkippedBtn = document.getElementById("btn-clear-skipped");
  if (clearSkippedBtn) {
    clearSkippedBtn.addEventListener("click", () => {
      skippedJobs = [];
      saveSkippedJobs();
      showNotification("Cleared all skipped jobs.");
    });
  }
}

function generateSimulatorOutreach(rec, txtArea) {
  setTimeout(() => {
    txtArea.value = `Hi ${rec.name.split(' ')[0]},\n\nI noticed you manage hiring at ${rec.company}. I'm pursuing my CS degree with hands-on projects built in React and Node.js. I'd love to connect and share my background for any upcoming Software Engineer opportunities!\n\nBest,\nHarsha Vardhan`;
    showNotification("Simulator outreach template loaded.");
  }, 400);
}

function generateSimulatorReply(mail, intent, txtArea) {
  setTimeout(() => {
    if (intent === 'accept-interview') {
      txtArea.value = `Hi Rohini,\n\nThank you for reaching out! I would love to schedule a technical chat. I am generally free on weekday afternoons (2 PM - 5 PM IST).\n\nBest regards,\nHarsha Vardhan`;
    } else if (intent === 'follow-up-status') {
      txtArea.value = `Hi Team,\n\nI wanted to follow up on the status of my application for the Software Engineer Intern role. Please let me know if you need any additional information.\n\nBest regards,\nHarsha Vardhan`;
    } else {
      txtArea.value = `Hi Rohini,\n\nThank you for the update. I appreciate your team's time in reviewing my profile.\n\nBest regards,\nHarsha Vardhan`;
    }
    showNotification("Simulator reply template loaded.");
  }, 400);
}
