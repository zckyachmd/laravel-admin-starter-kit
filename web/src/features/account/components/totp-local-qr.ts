import qrcode from 'qrcode-generator';

export function createTotpQr(secret: string, issuer: string, account: string) {
  const label = encodeURIComponent(issuer) + ':' + encodeURIComponent(account);
  const query = new URLSearchParams({ secret, issuer });
  // Keep the provisioning URI in this process; the image does not use a QR web service.
  const qr = qrcode(0, 'M');
  qr.addData('otpauth://totp/' + label + '?' + query.toString());
  qr.make();
  return qr.createDataURL(8, 32);
}
