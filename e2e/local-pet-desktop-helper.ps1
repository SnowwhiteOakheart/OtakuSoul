# Helper of `local-pet-desktop.mjs` (Windows only): a plain test window the pet can stand on, and
# a few looks at the real desktop. Reads commands from stdin, answers one JSON line each:
#   where                  -> the test window's frame (physical px), its id as the pet sees it, the work area
#   pet                    -> the frame of the pet window ("OtakuSoul Pet"), or null
#   front | max | normal   -> brings the test window to the front, maximises it, restores it
#   top Y                  -> moves the test window's top to Y (physical px)
#   full | unfull          -> the test window as a borderless fullscreen game (and back)
#   hotkey                 -> presses the pet's default shortcut (Ctrl+Alt+Shift+P)
#   move X Y               -> puts the mouse pointer at (X, Y) physical px
#   wiggle                 -> a mouse move by 0 px (counts as input, moves nothing)
#   shot X Y W H FILE      -> a PNG of that part of the screen
#   quit
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class Desk {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string cls, string title);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out RECT r, int size);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, int dx, int dy, uint data, UIntPtr extra);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  public static RECT Frame(IntPtr h) { RECT r; DwmGetWindowAttribute(h, 9, out r, 16); return r; }
}
'@
[Desk]::SetProcessDPIAware() | Out-Null

# Low in the work area, so the pet has room to fall onto it (physical px: the process is DPI aware).
$area = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$W = 760; $H = 360
$X = $area.Left + [int]($area.Width * 0.3); $Y = $area.Bottom - $H - 40
$form = New-Object System.Windows.Forms.Form
# Above other windows, so nothing of the user's covers its edge (the pet stays above it).
$form.TopMost = $true
$form.Text = 'OtakuSoul Testfenster'
$form.StartPosition = 'Manual'
$form.Location = New-Object System.Drawing.Point($X, $Y)
$form.Size = New-Object System.Drawing.Size($W, $H)
$form.BackColor = [System.Drawing.Color]::FromArgb(40, 44, 60)
$form.Show()
[System.Windows.Forms.Application]::DoEvents()

function Rect($r) { @{ left = $r.Left; top = $r.Top; right = $r.Right; bottom = $r.Bottom } }
function Say($o) { [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress)); [Console]::Out.Flush() }

# The window keeps answering its messages while it waits for a command (others move it, and a
# window that does not answer is replaced by Windows' "not responding" ghost). `Console.In` would
# block even when read asynchronously, so stdin is read as a plain stream.
$stdin = New-Object System.IO.StreamReader([Console]::OpenStandardInput())
Say @{ ready = $true }
while ($true) {
  $read = $stdin.ReadLineAsync()
  while (-not $read.IsCompleted) {
    [System.Windows.Forms.Application]::DoEvents()
    Start-Sleep -Milliseconds 15
  }
  $line = $read.Result
  if ($null -eq $line -or $line -eq 'quit') { break }
  $parts = $line.Split(' ')
  switch ($parts[0]) {
    'where' { Say @{ id = ('{0:x}' -f $form.Handle.ToInt64()); frame = (Rect ([Desk]::Frame($form.Handle))); area = @{ left = $area.Left; top = $area.Top; right = $area.Right; bottom = $area.Bottom } } }
    'pet' {
      $h = [Desk]::FindWindow($null, 'OtakuSoul Pet')
      if ($h -eq [IntPtr]::Zero) { Say @{ pet = $null } } else { Say @{ pet = (Rect ([Desk]::Frame($h))) } }
    }
    'front' {
      # Windows lets a background process take the foreground only right after a key: Alt down/up.
      [Desk]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [Desk]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
      [Desk]::SetForegroundWindow($form.Handle) | Out-Null; $form.Activate(); Say @{ ok = $true }
    }
    'max' { $form.WindowState = 'Maximized'; Say @{ ok = $true } }
    'top' {
      $r = [Desk]::Frame($form.Handle)
      $form.Top = $form.Top + [int]$parts[1] - $r.Top
      [System.Windows.Forms.Application]::DoEvents()
      Say @{ frame = (Rect ([Desk]::Frame($form.Handle))) }
    }
    'normal' { $form.WindowState = 'Normal'; Say @{ ok = $true } }
    'full' {
      $script:saved = $form.Bounds
      $form.FormBorderStyle = 'None'
      $form.Bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
      Say @{ ok = $true }
    }
    'unfull' {
      $form.FormBorderStyle = 'Sizable'
      $form.Bounds = $script:saved
      Say @{ ok = $true }
    }
    'hotkey' {
      foreach ($k in 0x11, 0x12, 0x10, 0x50) { [Desk]::keybd_event($k, 0, 0, [UIntPtr]::Zero) }
      foreach ($k in 0x50, 0x10, 0x12, 0x11) { [Desk]::keybd_event($k, 0, 2, [UIntPtr]::Zero) }
      Say @{ ok = $true }
    }
    'move' { [Desk]::SetCursorPos([int]$parts[1], [int]$parts[2]) | Out-Null; Say @{ ok = $true } }
    'wiggle' { [Desk]::mouse_event(1, 0, 0, 0, [UIntPtr]::Zero); Say @{ ok = $true } }
    'shot' {
      $bmp = New-Object System.Drawing.Bitmap([int]$parts[3], [int]$parts[4])
      $g = [System.Drawing.Graphics]::FromImage($bmp)
      $g.CopyFromScreen([int]$parts[1], [int]$parts[2], 0, 0, $bmp.Size)
      $bmp.Save(($parts[5..($parts.Length - 1)] -join ' '), [System.Drawing.Imaging.ImageFormat]::Png)
      $g.Dispose(); $bmp.Dispose()
      Say @{ ok = $true }
    }
    default { Say @{ error = $line } }
  }
  [System.Windows.Forms.Application]::DoEvents()
}
$form.Close()
