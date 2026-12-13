import { RL_GLOSSARY, MARKETS_GLOSSARY, PHILOSOPHY_GLOSSARY } from './glossary.js';

// Default topics and settings. Topics are edited as JSON in the dashboard's Settings view
// and stored in chrome.storage.local; these are only the starting point.

const search = (q, mode = 'live') => `https://x.com/search?q=${encodeURIComponent(q)}&src=typed_query&f=${mode}`;
const from = (handles) => '(' + handles.map((h) => `from:${h}`).join(' OR ') + ')';
const any = (terms) => '(' + terms.map((t) => (t.includes(' ') ? `"${t}"` : t)).join(' OR ') + ')';

// ---------- RL & frontier labs ----------

const LABS = [
  'OpenAI', 'AnthropicAI', 'GoogleDeepMind', 'GoogleAI', 'AIatMeta', 'xai',
  'deepseek_ai', 'Alibaba_Qwen', 'MistralAI', 'OpenAIDevs',
];
const LAB_PEOPLE = ['sama', 'demishassabis', 'ylecun', 'johnschulman2', 'polynoamial', '_jasonwei'];
const RL_PEOPLE = [
  'karpathy', 'natolambert', 'lilianweng', 'srush_nlp', 'willccbb', 'PrimeIntellect',
  'cwolferesearch', 'rasbt', 'EpochAIResearch', 'dwarkesh_sp', 'swyx', 'Thom_Wolf',
];
const PAPER_FEEDS = ['_akhaliq', 'arankomatsuzaki'];

const rl = {
  id: 'rl',
  name: 'RL & Frontier Labs',
  skipReplies: true,
  accounts: [...RL_PEOPLE],
  keywords: [
    'reinforcement learning', 'RL', 'RL environment', 'RL environments', 'RLVR', 'RLHF', 'RLAIF',
    'reward model', 'reward models', 'reward hacking', 'verifiable rewards', 'GRPO', 'PPO', 'DPO',
    'post-training', 'evals', 'benchmark', 'benchmarks', 'SWE-bench', 'ARC-AGI', 'frontier model',
    'frontier lab', 'reasoning model', 'test-time compute', 'agentic',
  ],
  exclude: ['giveaway', 'airdrop', 'follow for more', 'like and retweet', 'memecoin', 'presale', 'link in bio'],
  glossary: RL_GLOSSARY,
  columns: [
    {
      id: 'signal',
      name: 'Signal',
      description: 'Long posts, threads and X Articles from this topic, ranked by depth.',
      all: true,
      minLength: 220,
      sort: 'depth',
    },
    {
      id: 'labs',
      name: 'Lab Watch',
      description: 'What the frontier labs and their leads are shipping and saying.',
      accounts: [...LABS, ...LAB_PEOPLE],
      keywords: ['model card', 'system card', 'introducing', 'now available', 'we are releasing', "we're releasing", 'launch', 'technical report'],
      sort: 'latest',
    },
    {
      id: 'envs',
      name: 'Envs & Evals',
      description: 'RL environments, rewards, verifiers, graders and how models get measured.',
      keywords: [
        'RL environment', 'RL environments', 'environment', 'environments', 'gym', 'reward', 'rewards',
        'reward hacking', 'verifier', 'verifiers', 'verifiable', 'RLVR', 'grader', 'rubric', 'rubrics',
        'rollout', 'rollouts', 'eval', 'evals', 'benchmark', 'SWE-bench', 'terminal-bench', 'tau-bench',
        'ARC-AGI', "Humanity's Last Exam", 'HLE', 'contamination', 'saturated', 'leaderboard',
      ],
      sort: 'depth',
    },
    {
      id: 'papers',
      name: 'Papers & Code',
      description: 'Posts that link a paper, a model page or a repo.',
      accounts: PAPER_FEEDS,
      domains: ['arxiv.org', 'alphaxiv.org', 'openreview.net', 'huggingface.co', 'github.com'],
      sort: 'latest',
    },
  ],
  sources: [
    { name: 'Labs (latest)', url: search(`${from(LABS)} -filter:replies`) },
    { name: 'Lab leads (latest)', url: search(`${from(LAB_PEOPLE)} -filter:replies`) },
    { name: 'RL researchers (latest)', url: search(`${from(RL_PEOPLE)} -filter:replies`) },
    { name: 'RL environments talk', url: search(`${any(['RL environment', 'RL environments', 'RLVR', 'reward hacking', 'verifiable rewards'])} min_faves:20 -filter:replies lang:en`) },
    { name: 'Evals talk', url: search(`${any(['SWE-bench', 'ARC-AGI', 'terminal-bench', 'tau-bench', 'eval harness', 'evals'])} min_faves:50 -filter:replies lang:en`) },
    { name: 'RL papers', url: search(`url:arxiv.org ${any(['reinforcement learning', 'RL', 'reward model', 'post-training'])} min_faves:30 -filter:replies`) },
  ],
};

// ---------- Markets: US / UK / India ----------

const US = ['federalreserve', 'NickTimiraos', 'LizAnnSonders', 'elerianm', 'Claudia_Sahm', 'jasonfurman', 'TheStalwart', 'tracyalloway', 'biancoresearch', 'bySamRo'];
const UK = ['bankofengland', 'ONS', 'HMTreasury', 'OBR_UK', 'Ed_Conway', 'ResFoundation', 'TheIFS', 'Chris_Giles_', 'DuncanWeldon'];
const INDIA = ['RBI', 'SEBI_India', 'FinMinIndia', 'nsitharaman', 'NSEIndia', 'BSEIndia', 'deepakshenoy', 'Nithin0dha', 'ETMarkets'];

const markets = {
  id: 'markets',
  name: 'Markets: US · UK · India',
  skipReplies: true,
  accounts: [],
  keywords: [
    '=Fed', 'FOMC', 'ECB', 'BoE', 'BoJ', 'RBI', 'inflation', 'CPI', 'PCE', 'yields', 'bond market',
    'Treasuries', 'gilts', 'Nifty', 'Sensex', 'S&P 500', 'Nasdaq', 'FTSE', 'rupee', 'sterling',
    'recession', 'GDP', 'rate cut', 'rate hike', 'interest rates', 'earnings', 'IPO', 'stock market', 'macro',
  ],
  exclude: [
    '100x', 'telegram', 'free signals', 'paid group', 'join my', 'DM for', 'DM me', 'guaranteed returns',
    'to the moon', 'giveaway', 'memecoin', 'presale', 'multibagger tips', 'link in bio',
  ],
  glossary: MARKETS_GLOSSARY,
  columns: [
    {
      id: 'us',
      name: 'Macro · US',
      description: 'The Fed, Treasuries, inflation and jobs data, the dollar.',
      accounts: US,
      keywords: [
        '=Fed', 'FOMC', 'Powell', 'Treasury', 'Treasuries', '10-year', '2-year', 'yield curve', 'CPI', 'PCE',
        'payrolls', 'NFP', 'jobless claims', 'S&P 500', 'Nasdaq', 'dollar', 'DXY', 'US economy', 'tariff', 'tariffs',
      ],
      sort: 'latest',
    },
    {
      id: 'uk',
      name: 'Macro · UK',
      description: 'Bank of England, gilts, sterling, ONS data and the Budget.',
      accounts: UK,
      keywords: ['BoE', 'Bank of England', 'MPC', 'gilt', 'gilts', 'sterling', 'GBP', 'FTSE', 'ONS', 'OBR', 'UK inflation', 'UK economy', 'UK Budget', 'Chancellor'],
      sort: 'latest',
    },
    {
      id: 'india',
      name: 'Macro · India',
      description: 'RBI policy, rupee, Nifty and Sensex, SEBI, FII and DII flows.',
      accounts: INDIA,
      keywords: ['RBI', 'repo rate', 'Nifty', 'Sensex', 'SEBI', 'rupee', 'INR', 'GST', 'FII', 'FIIs', 'FPI', 'DII', 'India inflation', 'Indian economy', 'Union Budget'],
      sort: 'latest',
    },
    {
      id: 'micro',
      name: 'Micro · Companies',
      description: 'Earnings, guidance, IPOs and deals.',
      keywords: [
        'earnings', 'EPS', 'revenue', 'guidance', 'Q1', 'Q2', 'Q3', 'Q4', 'quarterly results', 'IPO', 'listing',
        'buyback', 'dividend', 'acquisition', 'merger', 'margins', 'profit', 'layoffs', 'valuation',
      ],
      sort: 'latest',
    },
    {
      id: 'events',
      name: 'Data & Events',
      description: 'Upcoming and fresh data releases and central bank meetings.',
      keywords: [
        'CPI', 'PCE', 'NFP', 'payrolls', 'GDP', 'PMI', 'FOMC', 'MPC', 'rate decision', 'policy meeting', 'minutes',
        'jobs report', 'inflation data', 'retail sales', 'this week', 'next week', 'week ahead', 'calendar', 'preview',
      ],
      sort: 'latest',
    },
  ],
  sources: [
    { name: 'US macro voices', url: search(`${from(US)} -filter:replies`) },
    { name: 'UK macro voices', url: search(`${from(UK)} -filter:replies`) },
    { name: 'India macro voices', url: search(`${from(INDIA)} -filter:replies`) },
    { name: 'US rates & data', url: search(`${any(['FOMC', 'Treasuries', 'CPI', 'payrolls', 'yield curve'])} min_faves:100 -filter:replies lang:en`) },
    { name: 'UK rates & data', url: search(`${any(['Bank of England', 'BoE', 'gilts', 'UK inflation'])} min_faves:30 -filter:replies lang:en`) },
    { name: 'India markets', url: search(`${any(['RBI', 'Nifty', 'Sensex', 'repo rate', 'FII'])} min_faves:50 -filter:replies`) },
    { name: 'Earnings & IPOs', url: search(`${any(['earnings', 'guidance', 'IPO'])} min_faves:200 -filter:replies lang:en`) },
  ],
};

// ---------- Philosophy: Stoicism & Hegel ----------

const STOIC_PEOPLE = ['dailystoic', 'RyanHoliday', 'mpigliucci'];

const STOIC_TERMS = [
  'Stoic', 'Stoics', 'Stoicism', 'Marcus Aurelius', 'Epictetus', 'Enchiridion', 'Seneca', 'Letters from a Stoic',
  'Musonius Rufus', 'Zeno of Citium', 'Chrysippus', 'Cleanthes', 'dichotomy of control', 'amor fati',
  'memento mori', 'premeditatio malorum', 'apatheia', 'eudaimonia', 'prohairesis', 'Stoa',
];

const HEGEL_TERMS = [
  'Hegel', 'Hegelian', 'Hegelianism', 'Phenomenology of Spirit', 'Phenomenology of Mind', 'Science of Logic',
  'Philosophy of Right', 'Encyclopedia of the Philosophical Sciences', 'Geist', 'Absolute Spirit', 'Absolute Idea',
  'Absolute Knowing', 'dialectic', 'dialectics', 'dialectical', 'Aufhebung', 'sublation', 'German idealism',
  'German Idealists', 'Kant', 'Fichte', 'Schelling', 'Hölderlin', 'Anerkennung', 'master-slave dialectic',
  'lord and bondsman', 'Owl of Minerva', 'Young Hegelians', 'Pippin', 'Brandom', 'Žižek', 'Zizek',
];

const philosophy = {
  id: 'philosophy',
  name: 'Stoicism & Hegel',
  skipReplies: true,
  accounts: [],
  keywords: [...STOIC_TERMS, ...HEGEL_TERMS],
  exclude: [
    'sigma', 'grindset', 'alpha male', 'high value man', 'high-value man', 'hustle culture',
    'dopamine detox', 'link in bio', 'DM me', 'giveaway',
  ],
  glossary: PHILOSOPHY_GLOSSARY,
  columns: [
    {
      id: 'stoic',
      name: 'Stoicism',
      description: 'Marcus, Epictetus, Seneca and the old Stoa: ethics, control, virtue.',
      accounts: STOIC_PEOPLE,
      keywords: [...STOIC_TERMS, 'Meditations', 'Discourses', 'virtue ethics', 'logos'],
      sort: 'depth',
    },
    {
      id: 'hegel',
      name: 'Hegel & German Idealism',
      description: 'Hegel, his Kantian background, dialectic, Spirit, recognition, and his readers.',
      keywords: [...HEGEL_TERMS, 'recognition', 'self-consciousness', 'Marx'],
      sort: 'depth',
    },
    {
      id: 'bridge',
      name: 'Where They Meet',
      description:
        'Hegel treats Stoicism in the Phenomenology as the first shape of free self-consciousness: freedom in thought that withdraws from the world. It passes into Skepticism and then the Unhappy Consciousness. Posts touching both traditions land here.',
      keywords: [
        'unhappy consciousness', 'Stoicism and Skepticism', 'Stoicism, Skepticism', 'freedom of self-consciousness',
        'inner freedom', 'master and slave', 'master and servant', 'lord and bondsman', 'Hegel on Stoicism',
      ],
      requireColumns: ['stoic', 'hegel'],
      sort: 'depth',
    },
    {
      id: 'longreads',
      name: 'Long Reads',
      description: 'The longest, densest posts and articles across both.',
      all: true,
      minLength: 400,
      sort: 'depth',
    },
  ],
  sources: [
    { name: 'Stoic voices', url: search(`${from(STOIC_PEOPLE)} -filter:replies`) },
    { name: 'Stoicism (popular)', url: search(`${any(['Stoicism', 'Epictetus', 'Marcus Aurelius', 'Seneca'])} min_faves:50 -filter:replies lang:en -sigma -grindset`) },
    { name: 'Hegel (latest)', url: search(`${any(['Hegel', 'Hegelian', 'Phenomenology of Spirit', 'Science of Logic'])} min_faves:10 -filter:replies lang:en`) },
    { name: 'German idealism', url: search(`${any(['German idealism', 'Fichte', 'Schelling', 'Aufhebung', 'dialectic'])} min_faves:20 -filter:replies lang:en`) },
    { name: 'Hegel × Stoicism', url: search(`${any(['unhappy consciousness', 'Hegel Stoicism', 'Hegel Stoic', 'lord and bondsman'])} -filter:replies lang:en`) },
    { name: 'Hegel (top this week)', url: search(`Hegel min_faves:100 -filter:replies lang:en`, 'top') },
  ],
};

export const DEFAULT_PROFILES = [rl, markets, philosophy];

export const DEFAULT_SETTINGS = {
  activeProfile: 'rl',
  retentionDays: 21,
  collector: { enabled: false, intervalMin: 4, scrollsPerVisit: 6, scope: 'all' },
  colSort: {},
  display: { hideShort: true, shortChars: 80 },
};

export function blankProfile(id) {
  return {
    id,
    name: 'New topic',
    skipReplies: true,
    accounts: [],
    keywords: [],
    exclude: [],
    glossary: [],
    columns: [{ id: 'all', name: 'Everything', all: true, sort: 'latest' }],
    sources: [],
  };
}

export async function loadProfiles() {
  const { profiles } = await chrome.storage.local.get('profiles');
  if (!Array.isArray(profiles)) return structuredClone(DEFAULT_PROFILES);
  // Topics saved before glossaries existed pick up the built-in one.
  const defaults = new Map(DEFAULT_PROFILES.map((p) => [p.id, p]));
  return profiles.map((p) =>
    p.glossary || !defaults.has(p.id) ? p : { ...p, glossary: structuredClone(defaults.get(p.id).glossary) },
  );
}

export function saveProfiles(profiles) {
  return chrome.storage.local.set({ profiles });
}

export async function loadSettings() {
  const { settings = {} } = await chrome.storage.local.get('settings');
  return {
    ...DEFAULT_SETTINGS,
    ...settings,
    collector: { ...DEFAULT_SETTINGS.collector, ...settings.collector },
    colSort: { ...settings.colSort },
    display: { ...DEFAULT_SETTINGS.display, ...settings.display },
  };
}

export function saveSettings(settings) {
  return chrome.storage.local.set({ settings });
}
