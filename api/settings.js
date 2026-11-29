import { route } from './_lib/http.js';
import { HttpError, baseUrl } from './_lib/model.js';

const str = (v, max) => String(v ?? '').trim().slice(0, max);

export function normalizeSettings(input = {}) {
  let url = str(input.baseUrl, 300);
  if (url && !/^https?:\/\//i.test(url)) throw new HttpError(400, 'O endereço do QR Code deve começar com http:// ou https://');
  if (url && !url.endsWith('/')) url += '/';
  let idUrl = str(input.idBaseUrl, 300);
  if (idUrl && !/^https?:\/\//i.test(idUrl)) throw new HttpError(400, 'O endereço de terceiros deve começar com http:// ou https://');
  const logo = str(input.logoUrl, 3_000_000);
  if (logo && !/^(https:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(logo)) throw new HttpError(400, 'Logo inválida.');
  return {
    company: str(input.company, 160),
    logoUrl: logo,
    baseUrl: url,
    idBaseUrl: idUrl,
    defaultPage: str(input.defaultPage, 30),
  };
}

export default route({
  async GET({ store }) {
    const settings = await store.getSettings();
    return { ok: true, settings: { company: '', logoUrl: '', baseUrl: '', idBaseUrl: '', defaultPage: '', ...settings }, fallbackBaseUrl: baseUrl() };
  },
  async POST({ body, store }) {
    const settings = await store.saveSettings(normalizeSettings(body));
    return { ok: true, settings };
  },
});
