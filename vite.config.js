import { resolve } from 'path';
import pkg from './package.json';

export default ({ mode }) => ({
    root: resolve(__dirname, 'src'),
    base: './',
    build: {
        outDir: '../dist',
        emptyOutDir: true,
        target: 'es2021',
        assetsInlineLimit: 0,
        minify: mode !== 'development',
    },
    server: {
        port: 8080,
        proxy: {
            '/api': 'http://localhost:5000',
            '/locale': 'http://localhost:5000',
        },
    },
    define: {
        APP_VERSION: JSON.stringify(pkg.version),
    },
});
