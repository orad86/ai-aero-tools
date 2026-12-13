/**
 * Shared HTML Templates and Styles for AI Aero Tools
 *
 * This module provides consistent styling and layout for all document-producing tools.
 * All tools that generate formattedHtml should use these shared components.
 */

import { escapeHtml } from "./escape-xml";

// Brand colors and design tokens
export const DESIGN_TOKENS = {
  colors: {
    primary: "#1a365d", // Deep navy blue
    secondary: "#2c5282", // Medium blue
    accent: "#3182ce", // Bright blue
    success: "#38a169", // Green
    warning: "#d69e2e", // Amber
    danger: "#e53e3e", // Red
    text: {
      primary: "#1a202c", // Near black
      secondary: "#4a5568", // Gray
      muted: "#718096", // Light gray
      inverse: "#ffffff", // White
    },
    background: {
      primary: "#ffffff",
      secondary: "#f7fafc",
      tertiary: "#edf2f7",
      highlight: "#ebf8ff",
    },
    border: {
      light: "#e2e8f0",
      medium: "#cbd5e0",
      dark: "#a0aec0",
    },
  },
  fonts: {
    primary: "'Inter', 'Segoe UI', Arial, sans-serif",
    mono: "'JetBrains Mono', 'Courier New', monospace",
  },
  spacing: {
    xs: "4px",
    sm: "8px",
    md: "16px",
    lg: "24px",
    xl: "32px",
  },
};

// Shared CSS styles used across all documents
export const SHARED_STYLES = `
  /* Reset and base */
  * { margin: 0; padding: 0; box-sizing: border-box; }
  
  body {
    font-family: ${DESIGN_TOKENS.fonts.primary};
    font-size: 10pt;
    line-height: 1.5;
    color: ${DESIGN_TOKENS.colors.text.primary};
    background: ${DESIGN_TOKENS.colors.background.primary};
    padding: 20px;
    max-width: 900px;
    margin: 0 auto;
  }
  
  /* Typography */
  h1 {
    font-size: 18pt;
    font-weight: 700;
    color: ${DESIGN_TOKENS.colors.primary};
    margin-bottom: 4px;
  }
  
  h2 {
    font-size: 12pt;
    font-weight: 600;
    color: ${DESIGN_TOKENS.colors.secondary};
    margin: 20px 0 10px;
    padding-bottom: 6px;
    border-bottom: 2px solid ${DESIGN_TOKENS.colors.border.light};
  }
  
  h3 {
    font-size: 10pt;
    font-weight: 600;
    color: ${DESIGN_TOKENS.colors.text.secondary};
    margin: 12px 0 6px;
  }
  
  /* Document header */
  .doc-header {
    text-align: center;
    padding-bottom: 16px;
    margin-bottom: 20px;
    border-bottom: 3px solid ${DESIGN_TOKENS.colors.primary};
  }
  
  .doc-header .logo {
    font-size: 8pt;
    font-weight: 600;
    color: ${DESIGN_TOKENS.colors.accent};
    text-transform: uppercase;
    letter-spacing: 2px;
    margin-bottom: 8px;
  }
  
  .doc-header .title {
    font-size: 20pt;
    font-weight: 700;
    color: ${DESIGN_TOKENS.colors.primary};
    margin-bottom: 4px;
  }
  
  .doc-header .subtitle {
    font-size: 12pt;
    color: ${DESIGN_TOKENS.colors.text.secondary};
    font-weight: 500;
  }
  
  .doc-header .meta {
    font-size: 9pt;
    color: ${DESIGN_TOKENS.colors.text.muted};
    margin-top: 8px;
  }
  
  /* Status badges */
  .status-badge {
    display: inline-block;
    padding: 6px 16px;
    border-radius: 4px;
    font-weight: 600;
    font-size: 10pt;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }
  
  .status-badge.success {
    background: ${DESIGN_TOKENS.colors.success};
    color: ${DESIGN_TOKENS.colors.text.inverse};
  }
  
  .status-badge.warning {
    background: ${DESIGN_TOKENS.colors.warning};
    color: ${DESIGN_TOKENS.colors.text.primary};
  }
  
  .status-badge.danger {
    background: ${DESIGN_TOKENS.colors.danger};
    color: ${DESIGN_TOKENS.colors.text.inverse};
  }
  
  .status-badge.info {
    background: ${DESIGN_TOKENS.colors.accent};
    color: ${DESIGN_TOKENS.colors.text.inverse};
  }
  
  /* Summary grid */
  .summary-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 12px;
    margin: 16px 0;
  }
  
  .summary-card {
    background: ${DESIGN_TOKENS.colors.background.secondary};
    border: 1px solid ${DESIGN_TOKENS.colors.border.light};
    border-radius: 6px;
    padding: 12px;
  }
  
  .summary-card .label {
    font-size: 8pt;
    font-weight: 600;
    color: ${DESIGN_TOKENS.colors.text.muted};
    text-transform: uppercase;
    letter-spacing: 0.5px;
    margin-bottom: 4px;
  }
  
  .summary-card .value {
    font-size: 16pt;
    font-weight: 700;
    color: ${DESIGN_TOKENS.colors.text.primary};
    font-family: ${DESIGN_TOKENS.fonts.mono};
  }
  
  .summary-card .subtext {
    font-size: 8pt;
    color: ${DESIGN_TOKENS.colors.text.muted};
    margin-top: 2px;
  }
  
  /* Tables */
  table {
    width: 100%;
    border-collapse: collapse;
    margin: 12px 0;
    font-size: 9pt;
  }
  
  thead th {
    background: ${DESIGN_TOKENS.colors.primary};
    color: ${DESIGN_TOKENS.colors.text.inverse};
    font-weight: 600;
    text-transform: uppercase;
    font-size: 8pt;
    letter-spacing: 0.5px;
    padding: 8px 10px;
    text-align: left;
  }
  
  tbody td {
    padding: 8px 10px;
    border-bottom: 1px solid ${DESIGN_TOKENS.colors.border.light};
  }
  
  tbody tr:nth-child(even) {
    background: ${DESIGN_TOKENS.colors.background.secondary};
  }
  
  tbody tr:hover {
    background: ${DESIGN_TOKENS.colors.background.highlight};
  }
  
  tbody tr.total-row {
    background: ${DESIGN_TOKENS.colors.background.tertiary};
    font-weight: 600;
  }
  
  .num, .number {
    text-align: right;
    font-family: ${DESIGN_TOKENS.fonts.mono};
  }
  
  .center {
    text-align: center;
  }
  
  /* Alerts and warnings */
  .alert {
    padding: 12px 16px;
    border-radius: 6px;
    margin: 16px 0;
  }
  
  .alert-warning {
    background: #fffbeb;
    border: 1px solid ${DESIGN_TOKENS.colors.warning};
    color: #92400e;
  }
  
  .alert-danger {
    background: #fef2f2;
    border: 1px solid ${DESIGN_TOKENS.colors.danger};
    color: #991b1b;
  }
  
  .alert-info {
    background: ${DESIGN_TOKENS.colors.background.highlight};
    border: 1px solid ${DESIGN_TOKENS.colors.accent};
    color: #1e40af;
  }
  
  .alert-success {
    background: #f0fdf4;
    border: 1px solid ${DESIGN_TOKENS.colors.success};
    color: #166534;
  }
  
  .alert h4 {
    font-size: 10pt;
    font-weight: 600;
    margin-bottom: 6px;
  }
  
  .alert ul {
    margin-left: 20px;
    font-size: 9pt;
  }
  
  .alert li {
    margin: 4px 0;
  }
  
  /* Info boxes */
  .info-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 8px;
    margin: 12px 0;
  }
  
  .info-row {
    display: flex;
    padding: 6px 0;
    border-bottom: 1px solid ${DESIGN_TOKENS.colors.border.light};
  }
  
  .info-row .label {
    flex: 0 0 140px;
    font-weight: 600;
    color: ${DESIGN_TOKENS.colors.text.secondary};
    font-size: 9pt;
  }
  
  .info-row .value {
    flex: 1;
    font-family: ${DESIGN_TOKENS.fonts.mono};
    font-size: 9pt;
  }
  
  /* Charts and visuals */
  .chart-container {
    margin: 20px 0;
    text-align: center;
    padding: 16px;
    background: ${DESIGN_TOKENS.colors.background.secondary};
    border-radius: 8px;
    border: 1px solid ${DESIGN_TOKENS.colors.border.light};
  }
  
  .chart-container svg {
    max-width: 100%;
    height: auto;
  }
  
  /* Flight phases */
  .phase-climb {
    background: #dbeafe !important;
  }
  
  .phase-cruise {
    background: ${DESIGN_TOKENS.colors.background.primary} !important;
  }
  
  .phase-descent {
    background: #fef3c7 !important;
  }
  
  .phase-toc-tod {
    background: #d1fae5 !important;
    font-weight: 600;
  }
  
  /* Document footer */
  .doc-footer {
    margin-top: 30px;
    padding-top: 16px;
    border-top: 2px solid ${DESIGN_TOKENS.colors.border.light};
    text-align: center;
    font-size: 8pt;
    color: ${DESIGN_TOKENS.colors.text.muted};
  }
  
  .doc-footer .disclaimer {
    font-style: italic;
    margin-bottom: 8px;
  }
  
  .doc-footer .branding {
    font-weight: 600;
    color: ${DESIGN_TOKENS.colors.accent};
  }
  
  /* Print styles */
  @media print {
    body {
      padding: 0;
      max-width: none;
    }
    table { font-size: 7pt; }
    thead th { padding: 4px 5px; font-size: 6.5pt; }
    tbody td { padding: 4px 5px; }
    
    .doc-header {
      page-break-after: avoid;
    }
    
    table {
      page-break-inside: auto;
    }
    
    tr {
      page-break-inside: avoid;
      page-break-after: auto;
    }
    
    h2 {
      page-break-after: avoid;
    }
    
    .chart-container {
      page-break-inside: avoid;
    }
  }
`;

/**
 * Document type identifiers for consistent naming
 */
export type DocumentType =
  "weight-balance" | "flight-plan" | "flight-briefing" | "nav-log" | "general";

// Text parameters of the helpers below (title, subtitle, label, items, ...)
// are plain text and are escaped here. Only `content` / `additionalStyles` of
// generateHtmlDocument are trusted HTML/CSS produced by our own templates.

/**
 * Generate the document header HTML
 */
export function generateDocHeader(options: {
  title: string;
  subtitle?: string;
  meta?: string;
  documentType?: DocumentType;
}): string {
  const { title, subtitle, meta, documentType } = options;
  const timestamp = new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";

  return `
  <div class="doc-header">
    <div class="logo">AI Aero Tools</div>
    <div class="title">${escapeHtml(title)}</div>
    ${subtitle ? `<div class="subtitle">${escapeHtml(subtitle)}</div>` : ""}
    <div class="meta">${escapeHtml(meta || `Generated: ${timestamp}`)}</div>
  </div>`;
}

/**
 * Generate the document footer HTML
 */
/** Added to every document footer whose disclaimer does not already say it. */
export const NOT_FOR_NAVIGATION = "Not for operational navigation.";

/** The footer disclaimer: the document's own text, always ending with NOT_FOR_NAVIGATION. */
export function footerDisclaimer(disclaimer?: string): string {
  const text =
    disclaimer ||
    "This document is for planning purposes only. Verify all data against official sources before flight.";
  return /not for operational navigation/i.test(text) ? text : `${text} ${NOT_FOR_NAVIGATION}`;
}

export function generateDocFooter(options?: {
  disclaimer?: string;
  documentType?: DocumentType;
}): string {
  const timestamp = new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";

  return `
  <div class="doc-footer">
    <div class="disclaimer">${escapeHtml(footerDisclaimer(options?.disclaimer))}</div>
    <div class="branding">Generated by AI Aero Tools | ${timestamp}</div>
  </div>`;
}

/**
 * Generate a status badge HTML
 */
export function generateStatusBadge(
  text: string,
  status: "success" | "warning" | "danger" | "info",
): string {
  return `<div class="status-badge ${status}">${escapeHtml(text)}</div>`;
}

/**
 * Generate a summary card HTML
 */
export function generateSummaryCard(options: {
  label: string;
  value: string;
  subtext?: string;
}): string {
  return `
  <div class="summary-card">
    <div class="label">${escapeHtml(options.label)}</div>
    <div class="value">${escapeHtml(options.value)}</div>
    ${options.subtext ? `<div class="subtext">${escapeHtml(options.subtext)}</div>` : ""}
  </div>`;
}

/**
 * Generate an alert/warning box HTML
 */
export function generateAlert(options: {
  title?: string;
  items: string[];
  type: "warning" | "danger" | "info" | "success";
}): string {
  if (options.items.length === 0) return "";

  const icons = {
    warning: "⚠️",
    danger: "🚨",
    info: "ℹ️",
    success: "✅",
  };

  return `
  <div class="alert alert-${options.type}">
    ${options.title ? `<h4>${icons[options.type]} ${escapeHtml(options.title)}</h4>` : ""}
    <ul>
      ${options.items.map((item) => `<li>${escapeHtml(item)}</li>`).join("\n      ")}
    </ul>
  </div>`;
}

/**
 * Generate a complete HTML document with shared styles
 */
export function generateHtmlDocument(options: {
  title: string;
  subtitle?: string;
  meta?: string;
  content: string;
  documentType?: DocumentType;
  disclaimer?: string;
  additionalStyles?: string;
}): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(options.title)}</title>
  <style>
${SHARED_STYLES}
${options.additionalStyles || ""}
  </style>
</head>
<body>
  ${generateDocHeader({
    title: options.title,
    subtitle: options.subtitle,
    meta: options.meta,
    documentType: options.documentType,
  })}
  
  ${options.content}
  
  ${generateDocFooter({
    disclaimer: options.disclaimer,
    documentType: options.documentType,
  })}
</body>
</html>`;
}

/**
 * Format a number for display
 */
export function formatNumber(value: number | undefined | null, decimals = 0): string {
  // Coerce so a string smuggled in through untyped input can never reach the HTML.
  const numericValue = Number(value);
  if (value === undefined || value === null || !Number.isFinite(numericValue)) return "N/A";
  return numericValue.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

/**
 * Format time in HH:MM format
 */
export function formatTime(minutes: number): string {
  const total = Math.round(minutes);
  const hrs = Math.floor(total / 60);
  const mins = total % 60;
  return `${hrs}:${mins.toString().padStart(2, "0")}`;
}
