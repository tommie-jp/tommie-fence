/**
 * npm から起こす手元版を、どの環境変数で起こし直すか。起こし直さなくてよければ null。
 *
 * **Windows の fontconfig は、起動したときの環境変数しか見ない** (`png.ts`)。起動した後で決めても効かず、図の英数字が
 * 明朝体に落ちる。だから Windows でだけ、フォントの設定を渡してサーバーを起こし直す。
 * `FONTCONFIG_FILE` が既に置かれていれば、それを尊重してそのまま動く。
 */
export function restartEnv(platform: NodeJS.Platform, env: NodeJS.ProcessEnv, fontsFile: string, isFile: (path: string) => boolean): NodeJS.ProcessEnv | null {
  if (platform !== 'win32' || env['FONTCONFIG_FILE'] || !isFile(fontsFile)) return null;
  return { ...env, FONTCONFIG_FILE: fontsFile };
}
