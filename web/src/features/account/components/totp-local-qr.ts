import qrcode from 'qrcode-generator';

export function createTotpQr(secret: string, issuer: string, account: string) {
  const label = encodeURIComponent(issuer) + ':' + encodeURIComponent(account);
  const query = new URLSearchParams({ secret, issuer });
  // Keep the provisioning URI in this process; the image does not use a QR web service.
  const qr = qrcode(0, 'M');
  qr.addData('otpauth://totp/' + label + '?' + query.toString());
  qr.make();
  const moduleSize = 8;
  const margin = 4;
  const modules = qr.getModuleCount();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = (modules + 2 * margin) * moduleSize;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('QR rendering unavailable');

  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#000';
  for (let row = 0; row < modules; row++) {
    for (let column = 0; column < modules; column++) {
      if (qr.isDark(row, column)) context.fillRect((margin + column) * moduleSize, (margin + row) * moduleSize, moduleSize, moduleSize);
    }
  }
  return canvas.toDataURL('image/png');
}
