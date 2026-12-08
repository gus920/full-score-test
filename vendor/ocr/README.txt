Photo reader files for Full Score (self hosted, nothing loads from other sites)

tesseract.min.js, worker.min.js   tesseract.js 5.1.1 (npm), Apache License 2.0, see LICENSE-tesseract.js.txt
core/*.wasm.js                    tesseract.js-core 5.1.1 (npm), LSTM builds with and without SIMD, Apache License 2.0, see LICENSE-tesseract.js-core.txt
lang/eng.traineddata.gz           @tesseract.js-data/eng 1.0.0, folder 4.0.0_best_int (from Tesseract tessdata, Apache License 2.0; npm package lists MIT)
lang/spa.traineddata.gz           @tesseract.js-data/spa 1.0.0, folder 4.0.0_best_int (same source and license)

SHA256SUMS.txt has the checksum of every file. The GitHub Pages workflow checks those sums after it decodes the language files. To update: npm install the new versions in a scratch folder,
copy the same files here, update SHA256SUMS.txt, then change OCR_VERSION in sw.js so phones download the new files.
