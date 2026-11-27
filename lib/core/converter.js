import fs from 'fs'
import path from 'path'
import os from 'os'
import crypto from 'crypto'
import ff from 'fluent-ffmpeg'

export function ffmpeg(buffer, args = [], inputExt = 'tmp', outputExt = 'tmp') {
  return new Promise((resolve, reject) => {
    const tmpDir = os.tmpdir()
    const id = crypto.randomBytes(6).toString('hex')
    const inPath = path.join(tmpDir, `${id}-in.${inputExt}`)
    const outPath = path.join(tmpDir, `${id}-out.${outputExt}`)
    fs.writeFileSync(inPath, buffer)

    function cleanup() {
      try { fs.unlinkSync(inPath) } catch {}
      try { fs.unlinkSync(outPath) } catch {}
    }

    ff(inPath)
      .addOutputOptions(args)
      .on('error', (err) => { cleanup(); reject(err) })
      .on('end', () => {
        try {
          const result = fs.readFileSync(outPath)
          cleanup()
          resolve(result)
        } catch (err) {
          cleanup(); reject(err)
        }
      })
      .save(outPath)
  })
}