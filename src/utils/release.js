// One version label for each deployment. Data revisions stay independent.
export function garageRelease(series,run) {
  const [major,minor,patch] = series.split('.')
  const prefix = major+'.'+minor+'.'
  return /^[1-9]\d*$/.test(run||'') ? prefix+run : prefix+patch+'-dev'
}
