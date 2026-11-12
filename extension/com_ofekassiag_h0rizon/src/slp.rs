//! Minecraft Java Server List Ping (https://minecraft.wiki/w/Java_Edition_protocol/Server_List_Ping),
//! following docs /docs/panel/extensions/concepts/speaking-game-protocols.

use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};

/// Hard cap on the status JSON we accept (vanilla responses are a few KiB; favicons ~10 KiB).
pub const MAX_STATUS_BYTES: usize = 256 * 1024;

pub async fn write_varint<W: AsyncWrite + Unpin>(w: &mut W, mut value: i32) -> std::io::Result<()> {
    loop {
        let mut byte = (value & 0x7F) as u8;
        value = ((value as u32) >> 7) as i32;
        if value != 0 {
            byte |= 0x80;
        }
        w.write_all(&[byte]).await?;
        if value == 0 {
            return Ok(());
        }
    }
}

pub async fn read_varint<R: AsyncRead + Unpin>(r: &mut R) -> std::io::Result<i32> {
    let mut result = 0i32;
    let mut shift = 0u32;
    loop {
        let byte = r.read_u8().await?;
        result |= ((byte & 0x7F) as i32) << shift;
        if byte & 0x80 == 0 {
            return Ok(result);
        }
        shift += 7;
        if shift >= 35 {
            return Err(std::io::Error::other("varint too long"));
        }
    }
}

/// Sends handshake + status request on `stream` and returns the raw status JSON.
///
/// The whole request is built in memory and written once: over the Wings query tunnel every write is one
/// WebSocket frame (`QueryStreamTunnel::poll_write`), so this is one frame instead of four.
pub async fn status<S: AsyncRead + AsyncWrite + Unpin>(
    stream: &mut S,
    host: &str,
    port: u16,
) -> std::io::Result<serde_json::Value> {
    // the handshake host is a protocol String(255); it's cosmetic for vanilla, so clamp rather than fail
    let mut cut = host.len().min(255);
    while !host.is_char_boundary(cut) {
        cut -= 1;
    }
    let host = &host[..cut];

    let mut body: Vec<u8> = Vec::with_capacity(16 + host.len());
    write_varint(&mut body, 0x00).await?; // handshake packet id
    write_varint(&mut body, -1).await?; // protocol version: "just pinging"
    write_varint(&mut body, host.len() as i32).await?;
    body.extend_from_slice(host.as_bytes());
    body.extend_from_slice(&port.to_be_bytes());
    write_varint(&mut body, 1).await?; // next state: status

    let mut request: Vec<u8> = Vec::with_capacity(body.len() + 8);
    write_varint(&mut request, body.len() as i32).await?;
    request.extend_from_slice(&body);
    write_varint(&mut request, 1).await?; // status request: length 1
    write_varint(&mut request, 0x00).await?; // packet id
    stream.write_all(&request).await?;
    stream.flush().await?;

    let packet_len = read_varint(stream).await?;
    if packet_len <= 0 || packet_len as usize > MAX_STATUS_BYTES + 10 {
        return Err(std::io::Error::other("bad status packet length"));
    }
    let packet_id = read_varint(stream).await?;
    if packet_id != 0x00 {
        return Err(std::io::Error::other(format!("unexpected packet id {packet_id}")));
    }
    let json_len = read_varint(stream).await?;
    if json_len < 0 || json_len as usize > MAX_STATUS_BYTES || json_len >= packet_len {
        return Err(std::io::Error::other("status response too large"));
    }
    let mut json = vec![0u8; json_len as usize];
    stream.read_exact(&mut json).await?;
    serde_json::from_slice(&json).map_err(std::io::Error::other)
}

/// Flattens a chat component (string, {text, extra[]}, or array) into plain text, dropping § codes.
pub fn plain_text(v: &serde_json::Value) -> String {
    fn walk(v: &serde_json::Value, out: &mut String) {
        match v {
            serde_json::Value::String(s) => out.push_str(s),
            serde_json::Value::Array(a) => a.iter().for_each(|x| walk(x, out)),
            serde_json::Value::Object(o) => {
                if let Some(t) = o.get("text") {
                    walk(t, out);
                } else if let Some(serde_json::Value::String(key)) = o.get("translate") {
                    // translatable component: no language files here, so show the key or its fallback
                    // (1.19.4+), then the arguments, e.g. "multiplayer.status.unknown"
                    match o.get("fallback") {
                        Some(serde_json::Value::String(f)) => out.push_str(f),
                        _ => out.push_str(key),
                    }
                    if let Some(serde_json::Value::Array(args)) = o.get("with") {
                        for a in args {
                            out.push(' ');
                            walk(a, out);
                        }
                    }
                }
                if let Some(e) = o.get("extra") {
                    walk(e, out);
                }
            }
            _ => {}
        }
    }
    let mut s = String::new();
    walk(v, &mut s);
    let mut out = String::with_capacity(s.len());
    let mut chars = s.chars();
    while let Some(c) = chars.next() {
        if c == '§' {
            chars.next();
        } else {
            out.push(c);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn varint_roundtrip() {
        for v in [0, 1, 127, 128, 255, 25565, 2_097_151, i32::MAX, -1] {
            let mut buf = Vec::new();
            write_varint(&mut buf, v).await.unwrap();
            assert_eq!(read_varint(&mut buf.as_slice()).await.unwrap(), v);
        }
    }

    #[tokio::test]
    async fn status_against_fake_server() {
        let (mut client, mut server) = tokio::io::duplex(4096);
        let srv = tokio::spawn(async move {
            // read handshake + request
            let len = read_varint(&mut server).await.unwrap();
            let mut hs = vec![0u8; len as usize];
            server.read_exact(&mut hs).await.unwrap();
            let len = read_varint(&mut server).await.unwrap();
            let mut rq = vec![0u8; len as usize];
            server.read_exact(&mut rq).await.unwrap();
            let json = r#"{"version":{"name":"Paper 1.21.10","protocol":773},"players":{"max":20,"online":2,"sample":[{"name":"Steve","id":"8667ba71-b85a-4004-af54-457a9734eed7"}]},"description":{"text":"§aHello ","extra":["world"]}}"#.as_bytes();
            let mut body = Vec::new();
            write_varint(&mut body, 0).await.unwrap();
            write_varint(&mut body, json.len() as i32).await.unwrap();
            body.extend_from_slice(json);
            write_varint(&mut server, body.len() as i32).await.unwrap();
            server.write_all(&body).await.unwrap();
        });
        let v = status(&mut client, "play.example", 25565).await.unwrap();
        srv.await.unwrap();
        assert_eq!(v["players"]["online"], 2);
        assert_eq!(plain_text(&v["description"]), "Hello world");
    }

    #[test]
    fn translate_components() {
        let v: serde_json::Value = serde_json::from_str(
            r#"{"translate":"chat.type.text","with":["Steve",{"text":"hi"}],"extra":[{"text":"!"}]}"#,
        )
        .unwrap();
        assert_eq!(plain_text(&v), "chat.type.text Steve hi!");
        let v: serde_json::Value = serde_json::from_str(r#"{"translate":"x.y","fallback":"A Server"}"#).unwrap();
        assert_eq!(plain_text(&v), "A Server");
    }
}
