const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');
const targetFormat = document.getElementById('targetFormat');
const qualitySlider = document.getElementById('qualitySlider');
const qualityVal = document.getElementById('qualityVal');
const qualityGroup = document.getElementById('qualityGroup');
const convertBtn = document.getElementById('convertBtn');
const fileList = document.getElementById('fileList');
const batchActions = document.getElementById('batchActions');
const downloadZipBtn = document.getElementById('downloadZipBtn');

let selectedFiles = [];
let convertedBlobs = [];
let objectUrls = new Set();
let isConverting = false;

function releaseObjectUrls() {
    objectUrls.forEach(url => URL.revokeObjectURL(url));
    objectUrls.clear();
}

function createObjectUrl(blob) {
    const url = URL.createObjectURL(blob);
    objectUrls.add(url);
    return url;
}

function getOutputName(file, ext) {
    const safeName = file.name.replace(/[\/\\\u0000-\u001F\u007F]/g, '_').trim();
    const dotIndex = safeName.lastIndexOf('.');
    const baseName = dotIndex > 0 ? safeName.substring(0, dotIndex) : safeName;

    return `${baseName || 'image'}.${ext}`;
}

function getUniqueZipName(name, usedNames) {
    const dotIndex = name.lastIndexOf('.');
    const baseName = dotIndex > 0 ? name.substring(0, dotIndex) : name;
    const extension = dotIndex > 0 ? name.substring(dotIndex) : '';

    let uniqueName = name;
    let counter = 2;

    while (usedNames.has(uniqueName.toLowerCase())) {
        uniqueName = `${baseName} (${counter++})${extension}`;
    }

    usedNames.add(uniqueName.toLowerCase());

    return uniqueName;
}

qualitySlider.addEventListener('input', () => {
    qualityVal.textContent = `${qualitySlider.value}%`;
});

targetFormat.addEventListener('change', () => {
    qualityGroup.style.opacity = targetFormat.value === 'image/png' ? '0.4' : '1';
});

dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('dragover');
});

dropZone.addEventListener('dragleave', () => {
    dropZone.classList.remove('dragover');
});

dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('dragover');

    if (!isConverting) {
        handleFiles(e.dataTransfer.files);
    }
});

fileInput.addEventListener('change', (e) => {
    handleFiles(e.target.files);
    fileInput.value = '';
});

function handleFiles(files) {
    if (isConverting) return;

    releaseObjectUrls();

    selectedFiles = Array.from(files).filter(file => file.type.startsWith('image/'));
    convertedBlobs = [];

    batchActions.classList.add('hidden');
    fileList.replaceChildren();

    selectedFiles.forEach((file, index) => {
        const li = document.createElement('li');
        li.className = 'file-item';
        li.id = `item-${index}`;

        const fileInfo = document.createElement('div');
        fileInfo.className = 'file-info';

        const fileName = document.createElement('span');
        fileName.className = 'file-name';
        fileName.textContent = file.name;

        const fileMeta = document.createElement('span');
        fileMeta.className = 'file-meta';
        fileMeta.textContent = `${(file.size / 1024).toFixed(1)} KB • Ready`;

        const fileStatus = document.createElement('span');
        fileStatus.className = 'file-status';
        fileStatus.style.color = '#94a3b8';
        fileStatus.textContent = 'Waiting';

        fileInfo.appendChild(fileName);
        fileInfo.appendChild(fileMeta);

        li.appendChild(fileInfo);
        li.appendChild(fileStatus);

        fileList.appendChild(li);
    });

    convertBtn.disabled = selectedFiles.length === 0;
}

convertBtn.addEventListener('click', async () => {
    if (isConverting || selectedFiles.length === 0) return;

    isConverting = true;
    convertBtn.disabled = true;
    fileInput.disabled = true;
    targetFormat.disabled = true;
    qualitySlider.disabled = true;

    convertedBlobs = [];

    const filesToConvert = [...selectedFiles];
    const format = targetFormat.value;

    const extensions = {
        'image/jpeg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp'
    };

    const ext = extensions[format];

    if (!ext) {
        isConverting = false;
        convertBtn.disabled = false;
        fileInput.disabled = false;
        targetFormat.disabled = false;
        qualitySlider.disabled = false;
        return;
    }

    const quality = Number(qualitySlider.value) / 100;

    try {
        for (let i = 0; i < filesToConvert.length; i++) {
            const file = filesToConvert[i];
            const itemEl = document.getElementById(`item-${i}`);

            if (!itemEl) continue;

            const statusEl = itemEl.querySelector('.file-status');
            statusEl.textContent = 'Converting...';

            try {
                const blob = await convertSingleImage(file, format, quality);

                const newName = getOutputName(file, ext);
                const url = createObjectUrl(blob);

                convertedBlobs.push({ name: newName, blob });

                itemEl.querySelector('.file-meta').textContent =
                    `${(blob.size / 1024).toFixed(1)} KB • Converted to .${ext.toUpperCase()}`;

                const downloadLink = document.createElement('a');
                downloadLink.href = url;
                downloadLink.download = newName;
                downloadLink.className = 'download-link';
                downloadLink.textContent = `Download .${ext}`;

                statusEl.replaceWith(downloadLink);

            } catch (err) {
                statusEl.textContent = 'Error';
                statusEl.style.color = '#ef4444';
                statusEl.title = err.message || 'Unknown error';
            }
        }

        if (convertedBlobs.length > 1) {
            batchActions.classList.remove('hidden');
        }

    } finally {
        isConverting = false;
        convertBtn.disabled = selectedFiles.length === 0;
        fileInput.disabled = false;
        targetFormat.disabled = false;
        qualitySlider.disabled = false;
    }
});

function convertSingleImage(file, format, quality) {
    return new Promise((resolve, reject) => {
        const sourceUrl = URL.createObjectURL(file);
        const img = new Image();

        let settled = false;
        let sourceRevoked = false;

        const revokeSource = () => {
            if (!sourceRevoked) {
                URL.revokeObjectURL(sourceUrl);
                sourceRevoked = true;
            }
        };

        const finish = (callback, value) => {
            if (settled) return;

            settled = true;
            revokeSource();
            callback(value);
        };

        img.onload = () => {
            let canvas;

            try {
                const width = img.naturalWidth;
                const height = img.naturalHeight;

                if (!width || !height) {
                    throw new Error('Invalid image dimensions');
                }

                canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;

                const ctx = canvas.getContext('2d');

                if (!ctx) {
                    throw new Error('Canvas context unavailable');
                }

                if (format === 'image/jpeg') {
                    ctx.fillStyle = '#FFFFFF';
                    ctx.fillRect(0, 0, canvas.width, canvas.height);
                }

                ctx.drawImage(img, 0, 0);

                revokeSource();

                canvas.toBlob((blob) => {
                    if (!blob) {
                        canvas.width = 0;
                        canvas.height = 0;
                        finish(reject, new Error('Conversion failed'));
                        return;
                    }

                    if (blob.type !== format) {
                        canvas.width = 0;
                        canvas.height = 0;
                        finish(reject, new Error('Requested image format is not supported'));
                        return;
                    }

                    canvas.width = 0;
                    canvas.height = 0;

                    finish(resolve, blob);
                }, format, quality);

            } catch (err) {
                if (canvas) {
                    canvas.width = 0;
                    canvas.height = 0;
                }

                finish(reject, err);
            }
        };

        img.onerror = () => {
            finish(reject, new Error('Image could not be decoded'));
        };

        img.src = sourceUrl;
    });
}

downloadZipBtn.addEventListener('click', async () => {
    if (downloadZipBtn.disabled || convertedBlobs.length === 0) return;

    downloadZipBtn.disabled = true;

    try {
        const zip = new JSZip();
        const usedNames = new Set();

        convertedBlobs.forEach(item => {
            const uniqueName = getUniqueZipName(item.name, usedNames);
            zip.file(uniqueName, item.blob);
        });

        const content = await zip.generateAsync({ type: 'blob' });
        const url = createObjectUrl(content);

        const link = document.createElement('a');
        link.href = url;
        link.download = 'converted_images.zip';
        link.click();

        setTimeout(() => {
            URL.revokeObjectURL(url);
            objectUrls.delete(url);
        }, 60000);

    } catch (err) {
        console.error('ZIP creation failed:', err);
        alert('ZIP creation failed.');

    } finally {
        downloadZipBtn.disabled = false;
    }
});

window.addEventListener('pagehide', releaseObjectUrls);

