/** Engine the API reports as the primary OCR extractor (`OCR_PRIMARY`, RIN-1882). */
export const DEFAULT_OCR_PRIMARY = 'landingai';

const ENGINE_LABEL_KEYS = {
  vision: 'ocrEngineVision',
  deepseek_ocr: 'ocrEngineDeepseekOcr',
  landingai: 'ocrEngineLandingai',
} as const;

export type KnownOcrEngineLabelKey = (typeof ENGINE_LABEL_KEYS)[keyof typeof ENGINE_LABEL_KEYS];

/** Message key for a known engine; unknown values return null so the caller shows the raw value. */
export function ocrEngineLabelKey(engine: string): KnownOcrEngineLabelKey | null {
  return Object.hasOwn(ENGINE_LABEL_KEYS, engine)
    ? ENGINE_LABEL_KEYS[engine as keyof typeof ENGINE_LABEL_KEYS]
    : null;
}

/** An older API omits the field; that means LandingAI is still the primary. */
export function isLandingAiInUse(ocrPrimary: string): boolean {
  return ocrPrimary === DEFAULT_OCR_PRIMARY;
}
