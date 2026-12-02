// The client build's page is client.html; Capacitor opens index.html. Also ship the icon.
const fs = require('fs');
fs.renameSync('dist-client/client.html', 'dist-client/index.html');
fs.copyFileSync('build-res/icon.png', 'dist-client/icon.png');
console.log('client build ready');
