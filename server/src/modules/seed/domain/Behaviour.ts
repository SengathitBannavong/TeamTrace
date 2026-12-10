// Member behaviours and Group kinds from ADR 0002 and spec/08-ai-feature.md → Data.
export const BEHAVIOURS = [
  'NORMAL',
  'FRONTEND',
  'BACKEND',
  'DOC_ROLE',
  'CARRIES_GROUP',
  'INACTIVE',
  'TINY_COMMITS',
  'LAST_MINUTE_RUSH',
] as const;
export type Behaviour = (typeof BEHAVIOURS)[number];

export const GROUP_KINDS = [
  'CODE_CENTRIC',
  'NON_CODE_ROLE',
  'FRONTEND_BACKEND_SPLIT',
  'SMALL_TOPIC',
  'LARGE_TOPIC',
] as const;
export type GroupKind = (typeof GROUP_KINDS)[number];

// The ground truth the flags are measured against. A documentation role or a member who carries
// the Group works fully although some Indicators look unusual; those must not be flagged.
export const IS_FREE_RIDER: Record<Behaviour, boolean> = {
  NORMAL: false,
  FRONTEND: false,
  BACKEND: false,
  DOC_ROLE: false,
  CARRIES_GROUP: false,
  INACTIVE: true,
  TINY_COMMITS: true,
  LAST_MINUTE_RUSH: true,
};

export const DESCRIPTION: Record<Behaviour, string> = {
  NORMAL: 'Works steadily on Tasks, code and reviews',
  FRONTEND: 'Full worker on the frontend: many lines changed per commit',
  BACKEND: 'Full worker on the backend: few lines changed per commit',
  DOC_ROLE: 'Design or documentation role: Tasks on time, good Peer Review, commits little',
  CARRIES_GROUP: 'Does far more than a Fair Share of everything',
  INACTIVE: 'Free-rider: almost no Tasks, commits or reviews',
  TINY_COMMITS: 'Free-rider: commits on many days but each commit changes only a few lines',
  LAST_MINUTE_RUSH: 'Free-rider: does a small share, all of it late in the last days',
};

export type Profile = {
  /** Tasks assigned, relative to a NORMAL member */
  taskWeight: number;
  /** chance an assigned Task whose deadline has passed is Done */
  doneRate: number;
  /** chance a Done Task was done by its deadline */
  onTimeRate: number;
  /** chance of committing on a day of the active window */
  commitDayRate: number;
  commitsPerDay: [number, number];
  linesPerCommit: [number, number];
  /** pull requests opened per week of the active window */
  prsPerWeek: number;
  /** chance of reviewing a pull request of another member */
  reviewRate: number;
  /** mean Peer Review score received (1–5) */
  peerScore: number;
  /** fraction of the elapsed Project before the member starts working */
  startsAt: number;
};

const normal: Profile = {
  taskWeight: 1,
  doneRate: 0.85,
  onTimeRate: 0.85,
  commitDayRate: 0.35,
  commitsPerDay: [1, 3],
  linesPerCommit: [20, 120],
  prsPerWeek: 0.6,
  reviewRate: 0.5,
  peerScore: 4,
  startsAt: 0,
};

export const PROFILES: Record<Behaviour, Profile> = {
  NORMAL: normal,
  FRONTEND: { ...normal, linesPerCommit: [120, 400] },
  BACKEND: { ...normal, linesPerCommit: [8, 40] },
  DOC_ROLE: {
    ...normal,
    doneRate: 0.95,
    onTimeRate: 0.95,
    commitDayRate: 0.05,
    commitsPerDay: [1, 1],
    linesPerCommit: [5, 30],
    prsPerWeek: 0.1,
    reviewRate: 0.1,
    peerScore: 4.4,
  },
  CARRIES_GROUP: {
    taskWeight: 2.2,
    doneRate: 0.95,
    onTimeRate: 0.9,
    commitDayRate: 0.7,
    commitsPerDay: [2, 5],
    linesPerCommit: [40, 200],
    prsPerWeek: 1.4,
    reviewRate: 0.9,
    peerScore: 4.8,
    startsAt: 0,
  },
  INACTIVE: {
    taskWeight: 0.35,
    doneRate: 0.3,
    onTimeRate: 0.4,
    commitDayRate: 0.03,
    commitsPerDay: [1, 1],
    linesPerCommit: [5, 40],
    prsPerWeek: 0.05,
    reviewRate: 0.03,
    peerScore: 1.8,
    startsAt: 0,
  },
  TINY_COMMITS: {
    taskWeight: 0.5,
    doneRate: 0.6,
    onTimeRate: 0.6,
    commitDayRate: 0.6,
    commitsPerDay: [2, 6],
    linesPerCommit: [1, 4],
    prsPerWeek: 0.2,
    reviewRate: 0.15,
    peerScore: 2.6,
    startsAt: 0,
  },
  LAST_MINUTE_RUSH: {
    taskWeight: 0.6,
    doneRate: 0.75,
    onTimeRate: 0,
    commitDayRate: 0.9,
    commitsPerDay: [2, 5],
    linesPerCommit: [30, 150],
    prsPerWeek: 1,
    reviewRate: 0.1,
    peerScore: 2.4,
    startsAt: 0.88,
  },
};

/** Topic size: scales the volume of Tasks, commits and lines of the whole Group. */
export const TOPIC_VOLUME: Record<GroupKind, number> = {
  CODE_CENTRIC: 1,
  NON_CODE_ROLE: 1,
  FRONTEND_BACKEND_SPLIT: 1,
  SMALL_TOPIC: 0.5,
  LARGE_TOPIC: 2.5,
};

export type GroupPlan = { name: string; kind: GroupKind; members: Behaviour[] };
export type ProjectPlan = {
  name: string;
  weeksElapsed: number;
  weeksLeft: number;
  groups: GroupPlan[];
};

// Project 1 has ≥ 20 eligible Students so the model runs (BR-18, mode HYBRID); Project 2 has
// fewer, so the analysis falls back to rules only (RULES_ONLY_FEW_STUDENTS, NFR-17).
export const DEMO_PLAN: ProjectPlan[] = [
  {
    name: 'IT4490 Demo — Software Design (hybrid)',
    weeksElapsed: 10,
    weeksLeft: 4,
    groups: [
      {
        name: 'Group 1',
        kind: 'CODE_CENTRIC',
        members: ['NORMAL', 'NORMAL', 'NORMAL', 'INACTIVE'],
      },
      {
        name: 'Group 2',
        kind: 'CODE_CENTRIC',
        members: ['CARRIES_GROUP', 'NORMAL', 'NORMAL', 'TINY_COMMITS'],
      },
      {
        name: 'Group 3',
        kind: 'NON_CODE_ROLE',
        members: ['NORMAL', 'NORMAL', 'NORMAL', 'DOC_ROLE'],
      },
      {
        name: 'Group 4',
        kind: 'NON_CODE_ROLE',
        members: ['NORMAL', 'NORMAL', 'DOC_ROLE', 'INACTIVE'],
      },
      {
        name: 'Group 5',
        kind: 'FRONTEND_BACKEND_SPLIT',
        members: ['FRONTEND', 'FRONTEND', 'BACKEND', 'BACKEND', 'LAST_MINUTE_RUSH'],
      },
      {
        name: 'Group 6',
        kind: 'SMALL_TOPIC',
        members: ['NORMAL', 'NORMAL', 'DOC_ROLE', 'INACTIVE'],
      },
      {
        name: 'Group 7',
        kind: 'LARGE_TOPIC',
        members: ['CARRIES_GROUP', 'NORMAL', 'NORMAL', 'NORMAL', 'LAST_MINUTE_RUSH'],
      },
    ],
  },
  {
    name: 'IT4490 Demo — Small class (rules only)',
    weeksElapsed: 8,
    weeksLeft: 6,
    groups: [
      {
        name: 'Group 1',
        kind: 'CODE_CENTRIC',
        members: ['NORMAL', 'NORMAL', 'NORMAL', 'INACTIVE'],
      },
      {
        name: 'Group 2',
        kind: 'NON_CODE_ROLE',
        members: ['NORMAL', 'NORMAL', 'DOC_ROLE', 'TINY_COMMITS'],
      },
    ],
  },
];
