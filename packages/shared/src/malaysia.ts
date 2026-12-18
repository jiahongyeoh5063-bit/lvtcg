/** 马来西亚 13 个州 + 3 个联邦直辖区。值与 Prisma 枚举 MyState 一致。 */
export const MY_STATES = [
  'JOHOR',
  'KEDAH',
  'KELANTAN',
  'MELAKA',
  'NEGERI_SEMBILAN',
  'PAHANG',
  'PERAK',
  'PERLIS',
  'PULAU_PINANG',
  'SABAH',
  'SARAWAK',
  'SELANGOR',
  'TERENGGANU',
  'KUALA_LUMPUR',
  'LABUAN',
  'PUTRAJAYA',
] as const;
export type MyState = (typeof MY_STATES)[number];

export const MY_STATE_LABELS: Record<MyState, string> = {
  JOHOR: 'Johor',
  KEDAH: 'Kedah',
  KELANTAN: 'Kelantan',
  MELAKA: 'Melaka',
  NEGERI_SEMBILAN: 'Negeri Sembilan',
  PAHANG: 'Pahang',
  PERAK: 'Perak',
  PERLIS: 'Perlis',
  PULAU_PINANG: 'Pulau Pinang',
  SABAH: 'Sabah',
  SARAWAK: 'Sarawak',
  SELANGOR: 'Selangor',
  TERENGGANU: 'Terengganu',
  KUALA_LUMPUR: 'W.P. Kuala Lumpur',
  LABUAN: 'W.P. Labuan',
  PUTRAJAYA: 'W.P. Putrajaya',
};

export const EAST_MALAYSIA_STATES: readonly MyState[] = ['SABAH', 'SARAWAK', 'LABUAN'];
export const WEST_MALAYSIA_STATES: readonly MyState[] = MY_STATES.filter(
  (s) => !EAST_MALAYSIA_STATES.includes(s),
);
