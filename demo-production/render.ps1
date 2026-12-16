param([switch]$PreviewOnly)
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    node compositions/prepare.ts
    if ($LASTEXITCODE) { throw 'Timeline generation failed' }
    $ffmpeg = Join-Path $PSScriptRoot 'node_modules/ffmpeg-static/ffmpeg.exe'
    if ($PreviewOnly) {
        npx remotion render compositions/index.tsx SIGMATA output/SIGMATA_DEMO_PREVIEW.mp4 --scale=0.5 --concurrency=4 --log=info
        if ($LASTEXITCODE) { throw 'Preview render failed' }
        exit 0
    }
    npx remotion render compositions/index.tsx SIGMATA output/MASTER_VIDEO.mp4 --concurrency=5 --log=info
    if ($LASTEXITCODE) { throw 'Master render failed' }
    & $ffmpeg -y -hide_banner -loglevel error -i output/MASTER_VIDEO.mp4 -f lavfi -i anullsrc=r=48000:cl=stereo -map 0:v:0 -map 1:a:0 -c:v copy -c:a aac -shortest -movflags +faststart output/SIGMATA_DEMO_1080P.mp4
    if ($LASTEXITCODE) { throw 'Master mux failed' }
    & $ffmpeg -y -hide_banner -loglevel error -i output/SIGMATA_DEMO_1080P.mp4 -vf scale=960:540 -c:v libx264 -preset fast -crf 23 -c:a copy -movflags +faststart output/SIGMATA_DEMO_PREVIEW.mp4
    if ($LASTEXITCODE) { throw 'Preview transcode failed' }
    $timeline = Get-Content compositions/timeline.json -Raw | ConvertFrom-Json
    $offset = 0
    foreach ($scene in $timeline) {
        $sample = $offset + [math]::Min(6, [math]::Floor($scene.frames / 120))
        & $ffmpeg -y -hide_banner -loglevel error -ss $sample -i output/SIGMATA_DEMO_1080P.mp4 -frames:v 1 -vf scale=640:360 "evidence/frame-$($scene.id).png"
        if ($LASTEXITCODE) { throw 'Frame extraction failed' }
        $offset += $scene.frames / 60
    }
    & $ffmpeg -hide_banner -i output/SIGMATA_DEMO_1080P.mp4 -t 0.1 -f null NUL 2>&1 | Set-Content evidence/media-verification.txt
    & $ffmpeg -hide_banner -loglevel error -xerror -i output/SIGMATA_DEMO_1080P.mp4 -f null NUL
    if ($LASTEXITCODE) { throw 'Master decode failed' }
} finally {
    Pop-Location
}
