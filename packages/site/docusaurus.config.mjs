// ProofGateの紹介サイト（GitHub Pages）。パッケージとしては公開しません。
// Landing page and quick start for ProofGate (GitHub Pages). Not published to npm.
import { themes } from "prism-react-renderer";

/** @type {import('@docusaurus/types').Config} */
const config = {
  title: "ProofGate",
  tagline: "A pre-deployment gate for AWS CDK",
  favicon: "img/favicon.svg",
  url: "https://mashharuki.github.io",
  baseUrl: "/proofgate/",
  organizationName: "mashharuki",
  projectName: "proofgate",
  trailingSlash: false,
  onBrokenLinks: "throw",
  markdown: { hooks: { onBrokenMarkdownLinks: "throw" } },
  i18n: { defaultLocale: "en", locales: ["en"] },
  presets: [
    [
      "classic",
      {
        docs: { routeBasePath: "docs", sidebarPath: "./sidebars.js" },
        blog: false,
        theme: { customCss: "./src/css/custom.css" },
      },
    ],
  ],
  themeConfig: {
    colorMode: { defaultMode: "light", disableSwitch: true, respectPrefersColorScheme: false },
    navbar: {
      title: "ProofGate",
      items: [
        { to: "/docs/quick-start", label: "Quick start", position: "left" },
        { to: "/docs/findings", label: "Findings", position: "left" },
        { to: "/docs/how-it-works", label: "How it works", position: "left" },
        { to: "/docs/limits", label: "Limits", position: "left" },
        { href: "https://www.npmjs.com/package/@proofgate-cdk/cdk-plugin", label: "npm", position: "right" },
        { href: "https://github.com/mashharuki/proofgate", label: "GitHub", position: "right" },
      ],
    },
    footer: {
      style: "light",
      copyright: "Apache-2.0. ProofGate checks a model of your stack; it does not prove IAM or CloudFormation semantics.",
    },
    prism: { theme: themes.github, darkTheme: themes.github },
  },
};

export default config;
