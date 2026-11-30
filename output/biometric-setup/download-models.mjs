import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
const models = [
 ['face_detection_yunet','face_detection_yunet_2023mar.onnx'],
 ['face_recognition_sface','face_recognition_sface_2021dec.onnx']
]
await mkdir('server/biometrics/models',{recursive:true})
await Promise.all(models.map(async ([folder,file])=>{
 const path=`models/${folder}/${file}`
 const pointer=await fetch(`https://raw.githubusercontent.com/opencv/opencv_zoo/main/${path}`,{signal:AbortSignal.timeout(20000)}).then(r=>{assert.ok(r.ok);return r.text()})
 const hash=pointer.match(/oid sha256:([a-f0-9]{64})/)?.[1]
 const size=Number(pointer.match(/size (\d+)/)?.[1])
 assert.ok(hash && size>100000,'Expected an official Git LFS model fingerprint')
 const response=await fetch(`https://media.githubusercontent.com/media/opencv/opencv_zoo/main/${path}`,{signal:AbortSignal.timeout(120000)})
 assert.ok(response.ok)
 const data=Buffer.from(await response.arrayBuffer())
 assert.equal(data.length,size)
 assert.equal(createHash('sha256').update(data).digest('hex'),hash)
 await writeFile(`server/biometrics/models/${file}`,data,{flag:'wx'})
 console.log(`${file}: verified ${size} bytes, SHA256 ${hash}`)
}))
