export const samples = [
  [
    "Seraphina",
    "奇幻冒险 · 森林守护者",
    "seraphina",
    "01_official_seraphina_v3.json",
  ],
  [
    "林彻",
    "赛博悬疑 · 记忆取证师",
    "lin-che",
    "02_neon_kessler_cyberpunk_cn_v2.json",
  ],
];

export function sampleCover(fileName: string) {
  const sample = samples.find((row) => row[3] === fileName);
  return sample ? "/studio/" + sample[2] + ".webp" : undefined;
}
