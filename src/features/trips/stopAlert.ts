'use client';
import { useEffect } from 'react';

/**
 * Avisos al estudiante cuando la camioneta se acerca (pedido de Ray, 2026-12-03): vibración, un
 * tono corto y una notificación del sistema. Funcionan con la app abierta, también en segundo
 * plano en Android; con la app cerrada o el iPhone bloqueado haría falta Web Push (servidor).
 */

/** Pide permiso de notificaciones; llamar desde un toque del usuario («Estoy aquí»). */
export function askNotifyPermission() {
  try {
    if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission();
  } catch {
    // Navegador sin notificaciones: quedan la vibración y el tono.
  }
}

function beep() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [0, 0.25].forEach((t) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.25, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.2);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.2);
    });
    setTimeout(() => void ctx.close(), 800);
  } catch {
    // Sin audio: no pasa nada.
  }
}

async function notify(tag: string, title: string, body: string) {
  navigator.vibrate?.([200, 100, 200, 100, 300]);
  beep();
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker?.getRegistration();
    const opts = { body, tag, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', renotify: true } as NotificationOptions;
    if (reg) await reg.showNotification(title, opts);
    else new Notification(title, opts);
  } catch {
    // Si el sistema no deja mostrarla, quedan la vibración, el tono y el aviso en pantalla.
  }
}

/** Avisa una sola vez (por pestaña) cuando `when` pasa a ser verdadero para esa clave. */
export function useStopAlert(key: string | null, when: boolean, title: string, body: string) {
  useEffect(() => {
    if (!key || !when) return;
    const k = `navia:aviso:${key}`;
    try {
      if (sessionStorage.getItem(k)) return;
      sessionStorage.setItem(k, '1');
    } catch {
      // Sin almacenamiento: puede repetirse, no es grave.
    }
    void notify(key, title, body);
  }, [key, when, title, body]);
}
