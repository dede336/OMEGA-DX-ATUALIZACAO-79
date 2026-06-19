const fs = require('fs');
const path = require('path');
const { createCanvas, loadImage } = require('canvas');

const pastaAssets = path.join(__dirname, 'assets');
if (!fs.existsSync(pastaAssets)) {
    print('A pasta assets nao foi encontrada!');
    process.exit(1);
}

fs.readdirSync(pastaAssets).forEach(async (arquivo) => {
    if (!arquivo.endsWith('.png') || arquivo === 'player.png') return;
    const caminho = path.join(pastaAssets, arquivo);
    
    try {
        const img = await loadImage(caminho);
        const canvas = createCanvas(img.width, img.height);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imgData.data;
        
        for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3] > 0) {
                const lum = (data[i] + data[i + 1] + data[i + 2]) / 3;
                if (lum > 220) { data[i] = 112; data[i+1] = 200; data[i+2] = 88; }
                else if (lum > 160) { data[i] = 72;  data[i+1] = 176; data[i+2] = 64; }
                else if (lum > 110) { data[i] = 56;  data[i+1] = 136; data[i+2] = 48; }
                else if (lum > 60) {  data[i] = 144; data[i+1] = 104; data[i+2] = 72; }
                else { data[i] = 16;  data[i+1] = 48;  data[i+2] = 24; }
            }
        }
        
        ctx.putImageData(imgData, 0, 0);
        const out = fs.createWriteStream(caminho);
        const stream = canvas.createPNGStream();
        stream.pipe(out);
        out.on('finish', () => console.log(`✓ ${arquivo} Colorido com Sucesso!`));
    } catch (e) {
        console.log(`Erro em ${arquivo}`);
    }
});
