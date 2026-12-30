import type { CurriculumUnit } from "../domain/types";

declare global {
  interface Window {
    __AXIOM_BLANK__?: boolean;
    __AXIOM_WELCOME__?: CurriculumUnit;
  }
}

// The portable bootstrap selects a profile before the app module runs.
export const personal = typeof window !== "undefined" && !!window.__AXIOM_BLANK__;
export const welcome = personal ? window.__AXIOM_WELCOME__ : undefined;
