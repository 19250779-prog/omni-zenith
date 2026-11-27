import uploadFile from './uploadFile.js'

export default async function uploadImage(buffer) {
  return uploadFile(buffer, 'image.jpg')
}