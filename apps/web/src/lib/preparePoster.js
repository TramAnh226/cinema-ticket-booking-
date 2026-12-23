import { POSTER_MAX_BYTES, posterUploadSchema } from '@cinema/shared';

function encode(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob?.type === 'image/webp') resolve(blob);
        else reject(new Error('Trình duyệt không thể tạo ảnh WebP.'));
      },
      'image/webp',
      quality,
    );
  });
}

function asBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(new Error('Không đọc được ảnh. Vui lòng chọn lại.'));
    reader.readAsDataURL(blob);
  });
}

export async function preparePoster(file, area) {
  if (!posterUploadSchema.shape.mimeType.safeParse(file.type).success) {
    throw new Error('Chọn ảnh JPG, PNG hoặc WebP.');
  }
  const source = await createImageBitmap(file).catch(() => null);
  if (!source) throw new Error('Không đọc được ảnh. Vui lòng chọn ảnh khác.');
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    const { x, y, width, height } = area;
    // Use original image coordinates, even after zooming or reopening the editor.
    for (const maxHeight of [1800, 1350, 999, 750, 540]) {
      const unit = Math.max(1, Math.floor(Math.min(width / 2, height / 3, maxHeight / 3)));
      canvas.width = 2 * unit;
      canvas.height = 3 * unit;
      context.drawImage(source, x, y, width, height, 0, 0, canvas.width, canvas.height);
      const blob = await encode(canvas, 0.88);
      if (blob.size <= POSTER_MAX_BYTES) {
        return { image: await asBase64(blob), mimeType: blob.type };
      }
    }
    throw new Error('Ảnh vẫn quá lớn sau khi nén. Vui lòng chọn ảnh khác.');
  } finally {
    source.close();
  }
}
