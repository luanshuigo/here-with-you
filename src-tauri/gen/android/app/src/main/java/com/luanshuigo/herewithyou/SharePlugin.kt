package com.luanshuigo.herewithyou

import android.app.Activity
import android.content.Intent
import androidx.core.content.FileProvider
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin
import java.io.File

@InvokeArg
class ShareArgs {
  lateinit var filename: String
  lateinit var content: String
}

/**
 * Hands an exported TXT to the system share sheet (Files, Drive, mail, chat…).
 * The file is written under the app cache, which the bundled FileProvider exposes read-only via a grant.
 */
@TauriPlugin
class SharePlugin(private val activity: Activity) : Plugin(activity) {
  @Command
  fun shareText(invoke: Invoke) {
    try {
      val args = invoke.parseArgs(ShareArgs::class.java)
      val name = args.filename.replace(Regex("[\\\\/:*?\"<>|\\p{Cntrl}]"), "_").ifBlank { "here-with-you.txt" }
      val dir = File(activity.cacheDir, "share").apply { mkdirs() }
      dir.listFiles()?.forEach { it.delete() }
      val file = File(dir, name)
      file.writeText(args.content, Charsets.UTF_8)
      val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", file)
      val send = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_STREAM, uri)
        putExtra(Intent.EXTRA_SUBJECT, name)
        putExtra(Intent.EXTRA_TITLE, name)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      val chooser = Intent.createChooser(send, "导出 TXT")
      chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      activity.startActivity(chooser)
      invoke.resolve()
    } catch (e: Exception) {
      invoke.reject(e.message ?: "share failed")
    }
  }
}
