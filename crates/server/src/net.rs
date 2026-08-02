use std::net::IpAddr;

/// IPv4 LAN addresses a phone on the same network can reach, most likely first.
pub fn lan_addresses() -> Vec<IpAddr> {
    let mut addrs: Vec<(bool, IpAddr)> = if_addrs::get_if_addrs()
        .unwrap_or_default()
        .into_iter()
        .filter(|i| !i.is_loopback())
        .filter_map(|i| match i.ip() {
            IpAddr::V4(v4) if !v4.is_link_local() => {
                // Hotspot subnets (Android 192.168.x, iPhone 172.20.10.x, Windows 192.168.137.x)
                // are private ranges; rank private IPv4 first.
                Some((v4.is_private(), IpAddr::V4(v4)))
            }
            _ => None,
        })
        .collect();
    addrs.sort_by(|a, b| b.0.cmp(&a.0));
    addrs.into_iter().map(|(_, ip)| ip).collect()
}
