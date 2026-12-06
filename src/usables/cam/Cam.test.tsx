// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { CamFrame } from './Cam.tsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => { document.body.innerHTML = ''; });

describe('CamFrame', () => {
  it('is just the border: the camera is an OBS source, so the browser never asks for it', async () => {
    const getUserMedia = vi.fn();
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
    const el = document.createElement('div');
    const root = createRoot(el);
    act(() => root.render(<CamFrame />));
    await act(async () => {});
    expect(el.querySelector('.cam-frame')).not.toBeNull();
    expect(el.querySelector('video')).toBeNull();
    expect(getUserMedia).not.toHaveBeenCalled();
  });
});
