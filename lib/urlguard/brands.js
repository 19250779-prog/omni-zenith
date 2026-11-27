/**
 * Daftar brand yang sering dicatut + domain resminya.
 *
 * ⚠️ Ditulis manual. Cek dulu sebelum nambah/ngandelin: salah isi domain di sini
 * berarti bot nunjuk user ke website yang salah.
 *
 * keywords  = token (kata utuh) yang dianggap menyebut brand tsb
 * ambiguous = bagian keywords yang juga kata biasa/singkatan (dana, bca, ...), bukti lebih lemah
 * official  = domain resmi; subdomain-nya (mis. accounts.google.com) ikut dianggap resmi
 */

export const BRANDS = [
  { name: 'DANA', official: ['dana.id'], keywords: ['dana', 'danakaget', 'danahadiah', 'daget'], ambiguous: ['dana'] },
  { name: 'Google', official: ['google.com', 'gmail.com', 'google.co.id'], keywords: ['google', 'gmail'] },
  { name: 'Facebook', official: ['facebook.com', 'fb.com', 'fb.me'], keywords: ['facebook', 'fb'], ambiguous: ['fb'] },
  { name: 'WhatsApp', official: ['whatsapp.com', 'wa.me'], keywords: ['whatsapp'] },
  { name: 'Instagram', official: ['instagram.com'], keywords: ['instagram'] },
  { name: 'TikTok', official: ['tiktok.com'], keywords: ['tiktok'] },
  { name: 'Shopee', official: ['shopee.co.id', 'shopee.com', 'shopeepay.co.id'], keywords: ['shopee', 'shopeepay'] },
  { name: 'Tokopedia', official: ['tokopedia.com'], keywords: ['tokopedia'] },
  { name: 'Gojek/GoPay', official: ['gojek.com', 'gopay.co.id'], keywords: ['gojek', 'gopay'] },
  { name: 'OVO', official: ['ovo.id'], keywords: ['ovo'], ambiguous: ['ovo'] },
  { name: 'BCA', official: ['bca.co.id', 'klikbca.com'], keywords: ['bca', 'klikbca'], ambiguous: ['bca'] },
  { name: 'BRI', official: ['bri.co.id'], keywords: ['bri', 'brimo'], ambiguous: ['bri'] },
  { name: 'BNI', official: ['bni.co.id'], keywords: ['bni'], ambiguous: ['bni'] },
  { name: 'Mandiri', official: ['bankmandiri.co.id'], keywords: ['mandiri', 'bankmandiri'], ambiguous: ['mandiri'] },
  { name: 'Telkomsel', official: ['telkomsel.com'], keywords: ['telkomsel'] },
  { name: 'PayPal', official: ['paypal.com'], keywords: ['paypal'] },
  { name: 'Netflix', official: ['netflix.com'], keywords: ['netflix'] },
]
