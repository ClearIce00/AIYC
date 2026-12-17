import { api } from './http';
import type { SliderChallenge, SliderVerifyResult } from './types';

export function fetchSliderChallenge() {
  return api<SliderChallenge>('/api/captcha/slider');
}

export function verifySliderChallenge(id: string, position: number) {
  return api<SliderVerifyResult>('/api/captcha/slider/verify', { method: 'POST', body: { id, position } });
}
