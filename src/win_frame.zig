//! Windows: the title bar in the page's own colours.
//!
//! The app keeps the system title bar on Windows, and the SDK paints it
//! light or dark by the OS setting, whatever the app's theme is. The page
//! names its colours (`studio.windowTheme`, bridge_window.zig) and DWM draws
//! the caption with them, so the bar and the page read as one surface.
//!
//! Windows 10 knows only the dark-mode attribute; the colours need Windows
//! 11 and are refused, harmlessly, before it. On every other platform
//! `paint` does nothing and returns false.
//!
//! The window also gets the app's icon here: the SDK registers its window
//! class without one, so the bar and the taskbar showed Windows' own.

const std = @import("std");
const builtin = @import("builtin");
const win_close = @import("win_close.zig");

const is_windows = builtin.os.tag == .windows;

const win = if (is_windows) struct {
    const W = std.os.windows;
    const SetAttribute = *const fn (?*anyopaque, u32, *const anyopaque, u32) callconv(.winapi) i32;
    extern "kernel32" fn LoadLibraryW(name: [*:0]const u16) callconv(.winapi) ?*anyopaque;
    extern "kernel32" fn GetProcAddress(module: *anyopaque, name: [*:0]const u8) callconv(.winapi) ?*anyopaque;
    extern "kernel32" fn GetModuleHandleW(name: ?[*:0]const u16) callconv(.winapi) ?*anyopaque;
    extern "user32" fn GetDpiForWindow(hwnd: *anyopaque) callconv(.winapi) u32;
    extern "user32" fn LoadImageW(instance: ?*anyopaque, name: usize, kind: u32, width: i32, height: i32, flags: u32) callconv(.winapi) ?*anyopaque;
    extern "user32" fn SendMessageW(hwnd: *anyopaque, message: u32, wparam: usize, lparam: isize) callconv(.winapi) isize;
} else struct {};

const dark_mode_attribute: u32 = 20;
const caption_attribute: u32 = 35;
const text_attribute: u32 = 36;
/// DWMWA_COLOR_DEFAULT: the system's own colour again.
pub const system_color: u32 = 0xFFFFFFFF;

/// "#RRGGBB" as a COLORREF (0x00BBGGRR); null for anything else.
pub fn colorRef(hex: []const u8) ?u32 {
    if (hex.len != 7 or hex[0] != '#') return null;
    for (hex[1..]) |c| if (!std.ascii.isHex(c)) return null;
    const rgb = std.fmt.parseInt(u32, hex[1..], 16) catch return null;
    return ((rgb & 0xFF) << 16) | (rgb & 0xFF00) | (rgb >> 16);
}

/// The icon in the program's resources (build.zig addWindowsResources).
const icon_resource: usize = 1;
const image_icon: u32 = 1;
/// Shared: the system keeps one copy and frees it with the process.
const lr_shared: u32 = 0x8000;
const wm_seticon: u32 = 0x0080;

/// The side of the small (title bar) or big (taskbar, Alt+Tab) icon at `dpi`.
pub fn iconSide(big: bool, dpi: u32) i32 {
    const side: u32 = if (big) 32 else 16;
    return @intCast((side * @max(dpi, 96) + 48) / 96);
}

/// The app's icon on its window. UI thread only; again after a move to a
/// screen of another scale it is only drawn from another size.
fn setIcon(hwnd: *anyopaque) void {
    if (comptime !is_windows) return;
    const dpi = win.GetDpiForWindow(hwnd);
    for ([_]bool{ false, true }) |big| {
        const side = iconSide(big, dpi);
        const icon = win.LoadImageW(win.GetModuleHandleW(null), icon_resource, image_icon, side, side, lr_shared) orelse continue;
        _ = win.SendMessageW(hwnd, wm_seticon, @intFromBool(big), @bitCast(@intFromPtr(icon)));
    }
}

/// Paint the title bar and put the icon in it. UI thread only. True when DWM took the dark-mode
/// attribute (the colours are best effort).
pub fn paint(dark: bool, caption: u32, text: u32) bool {
    if (comptime !is_windows) return false;
    const hwnd = win_close.hostWindow() orelse return false;
    setIcon(hwnd);
    const dwm = win.LoadLibraryW(std.unicode.utf8ToUtf16LeStringLiteral("dwmapi.dll")) orelse return false;
    const address = win.GetProcAddress(dwm, "DwmSetWindowAttribute") orelse return false;
    const set: win.SetAttribute = @ptrCast(@alignCast(address));
    const on: i32 = @intFromBool(dark);
    const taken = set(hwnd, dark_mode_attribute, &on, @sizeOf(i32)) >= 0;
    _ = set(hwnd, caption_attribute, &caption, @sizeOf(u32));
    _ = set(hwnd, text_attribute, &text, @sizeOf(u32));
    return taken;
}

test "a page colour becomes a COLORREF; anything else is refused" {
    try std.testing.expectEqual(@as(?u32, 0x00EAEEEC), colorRef("#ECEEEA"));
    try std.testing.expectEqual(@as(?u32, 0x001D1F1A), colorRef("#1A1F1D"));
    for ([_][]const u8{ "", "#FFF", "ECEEEA0", "#GGGGGG", "#+12345", "rgb(1,2,3)" }) |bad| try std.testing.expect(colorRef(bad) == null);
}

test "painting the title bar is a no-op away from Windows" {
    if (is_windows) return error.SkipZigTest;
    try std.testing.expect(!paint(true, 0, 0));
}

test "the icon is asked for at the size the screen shows it" {
    try std.testing.expectEqual(@as(i32, 16), iconSide(false, 96));
    try std.testing.expectEqual(@as(i32, 24), iconSide(false, 144));
    try std.testing.expectEqual(@as(i32, 64), iconSide(true, 192));
    try std.testing.expectEqual(@as(i32, 16), iconSide(false, 0));
}
