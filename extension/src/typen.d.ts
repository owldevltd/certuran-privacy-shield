/** Certuran — proprietary software. Copyright (c) 2026 OwlDev Limited (Cyprus). All rights reserved. */
declare module 'mammoth/mammoth.browser.js' {
  const mammoth: { convertToHtml(input: { arrayBuffer: ArrayBuffer }): Promise<{ value: string; messages: unknown[] }> };
  export default mammoth;
}
