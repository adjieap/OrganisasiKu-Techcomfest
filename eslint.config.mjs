import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = [
  ...nextVitals,
  ...nextTs,
  {
    ignores: [
      ".next/**",
      "out/**",
      "build/**",
      "drizzle/**",
      ".agent/**",
      ".agents/**",
      ".gemini/**",
      ".opencode/**",
      ".impeccable/**",
      "next-env.d.ts",
    ],
  },
];

export default eslintConfig;
