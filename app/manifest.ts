import type { MetadataRoute } from 'next';
import { APP_NAME, LOGO_SRC, SCHOOL_NAME } from '@/lib/config';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${APP_NAME} – ${SCHOOL_NAME}`,
    short_name: APP_NAME,
    start_url: '/',
    display: 'standalone',
    background_color: '#f8fafc',
    theme_color: '#065f46',
    icons: [{ src: LOGO_SRC, sizes: '512x512', type: 'image/png' }],
  };
}
