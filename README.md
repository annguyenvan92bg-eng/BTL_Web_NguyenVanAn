# Thông tin sinh viên
- Họ và tên : Nguyễn Văn An
- MSSV : K235480106002
- Lớp : K59KTP.K01
- Học phần : Phát triển ứng dụng trên nền Web

# BÀI TẬP 1: Xây dựng hạ tầng máy chủ và triển khai đa tên miền (Multi-domain Hosting)

## Bước 1.1. Thiết lập môi trường Linux (WSL2, Ubuntu 26.04)

Mở PowerShell bằng quyền Administrator:

```powershell
wsl --install -d Ubuntu-26.04
wsl -l -v
```

Khởi động lại nếu được yêu cầu, đặt tên người dùng và mật khẩu cho Ubuntu, bật `systemd` để Docker chạy.

```bash
sudo tee /etc/wsl.conf > /dev/null <<'EOF'
[boot]
systemd=true
EOF
```

Thoát và khởi động lại WSL từ PowerShell: `wsl --shutdown`, sau đó mở lại Ubuntu và kiểm tra:

```bash
lsb_release -a
systemctl is-system-running
```

![Ubuntu chạy trên WSL2](images/01-wsl-ubuntu.png)

*Hình 1.1: Ubuntu 26.04 chạy trên WSL2.*

Ảnh này cho thấy đã cài đặt thành công Ubuntu 26.04 chạy trên WSL2, hoàn tất tài khoản người dùng và bật thành công `systemd`.

## Bước 1.2. Cài Docker Engine và Docker Compose

Cài theo kho apt chính thức của Docker:

```bash
sudo apt update
sudo apt install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}") stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo usermod -aG docker $USER && newgrp docker
```

![Cài Docker và Docker Compose](images/cai-docker.png)

Kiểm tra:

```bash
docker --version
docker compose version
docker run --rm hello-world
```

![Docker và Docker Compose](images/02-docker-version.png)

*Hình 1.2: Phiên bản Docker, Docker Compose và kết quả chạy `hello-world`.*

## Bước 1.3. Triển khai tên miền bằng Cloudflare

- Tên miền sử dụng: `anxper.id.vn`

1. Đăng nhập [dash.cloudflare.com](https://dash.cloudflare.com), chọn **Add a domain**, nhập `anxper.id.vn`, chọn gói Free.
2. Cloudflare cung cấp 2 nameserver. Vào trang quản lý tên miền tại nhà đăng ký (nơi đã mua `.id.vn`) và đổi nameserver sang 2 giá trị đó.
3. Chờ trạng thái tên miền chuyển sang **Active**.

![Tên miền Active trên Cloudflare](images/03-cloudflare-domain-active.png)

*Hình 1.3: Tên miền ở trạng thái Active.*

## Bước 1.4. Tạo Cloudflare Tunnel và khai báo tên miền phụ

1. Vào **Networking → Tunnels → Create Tunnel**, chọn loại *Cloudflared*, đặt tên `btl-nguyenvanan`.
2. Ở bước chọn môi trường, chọn **Docker** và sao chép chuỗi token nằm sau `--token`-ở chỗ này chủ yếu để lấy được TUNNEL_TOKEN
3. Mở tunnel, vào mục **Routes → Add route → Published application**, tạo 2 route cho 2 trang web 

| Subdomain | Domain | Service type | Service URL |
|---|---|---|---|
| `web1` | `anxper.id.vn` | HTTP | `nginx:80` |
| `web2` | `anxper.id.vn` | HTTP | `nginx:80` |

Cloudflare tự động tạo bản ghi DNS (CNAME) cho từng subdomain. Cả hai đều trỏ về `nginx:80`: việc phân tách thành hai website do Nginx đảm nhiệm thông qua `server_name`.

![Tunnel và routes](images/cloudflare-routes.png)

*Hình 1.4: Hai published application route .*

## Bước 1.5. Tạo thư mục dự án và tệp cấu hình

Tạo cấu trúc thư mục dự án, đồng thời cấp quyền cho thư mục dữ liệu của Node-RED (container chạy với uid 1000):

```bash
mkdir -p ~/BTL_Web_NguyenVanAn_K235480106002
cd ~/BTL_Web_NguyenVanAn_K235480106002
mkdir -p nginx/conf.d sites/web1 sites/web2 nodered/data images

sudo chown -R 1000:1000 nodered/data
```
Và file .env để lưu các thông tin cần giữ bí mật (như tunnel_token...)

### Cấu hình file docker-compose.yml

```yaml
services:
  nginx:
    image: nginx:stable-alpine
    container_name: an_nginx
    restart: unless-stopped
    depends_on:
      - nodered
    volumes:
      - ./nginx/conf.d:/etc/nginx/conf.d:ro
      - ./sites:/usr/share/nginx/sites:ro
    ports:
      - "127.0.0.1:8081:80"
    networks: [webnet]

  nodered:
    image: nodered/node-red:latest
    container_name: an_nodered
    restart: unless-stopped
    environment:
      - TZ=Asia/Ho_Chi_Minh
    volumes:
      - ./nodered/data:/data
    ports:
      - "127.0.0.1:1880:1880"
    networks: [webnet]

  mariadb:
    image: mariadb:11
    container_name: an_mariadb
    restart: unless-stopped
    environment:
      MARIADB_ROOT_PASSWORD: ${DB_ROOT_PASSWORD}
      MARIADB_DATABASE: ${DB_NAME}
      MARIADB_USER: ${DB_USER}
      MARIADB_PASSWORD: ${DB_PASSWORD}
      TZ: Asia/Ho_Chi_Minh
    volumes:
      - mariadb_data:/var/lib/mysql
    healthcheck:
      test: ["CMD", "healthcheck.sh", "--connect", "--innodb_initialized"]
      interval: 10s
      timeout: 5s
      retries: 10
    networks: [webnet]

  phpmyadmin:
    image: phpmyadmin:5
    container_name: an_phpmyadmin
    restart: unless-stopped
    depends_on:
      mariadb:
        condition: service_healthy
    environment:
      PMA_HOST: mariadb
    ports:
      - "127.0.0.1:8080:80"
    networks: [webnet]

  cloudflared:
    image: cloudflare/cloudflared:latest
    container_name: an_cloudflared
    restart: unless-stopped
    command: tunnel --no-autoupdate run
    environment:
      TUNNEL_TOKEN: ${TUNNEL_TOKEN}
    depends_on:
      - nginx
    networks: [webnet]

networks:
  webnet:
    driver: bridge

volumes:
  mariadb_data:
```
![alt text](images/cau-hinh-yml.png)

*Hình 1.5: Cấu hình các dịch vụ trong docker compose.yml*

*Ảnh này cho thấy cấu hình để triển khai đồng thời các dịch vụ: nginx, nodered, mariadb, phpmyadmin và cloudflared trong docker-compose.yml

### Cấu hình nginx/conf.d/sites.conf

```nginx
server {
    listen 80;
    server_name web1.anxper.id.vn;
    charset utf-8;

    root  /usr/share/nginx/sites/web1;
    index index.html;

    location / {
        try_files $uri $uri/ =404;
    }
}

server {
    listen 80;
    server_name web2.anxper.id.vn;
    charset utf-8;

    root  /usr/share/nginx/sites/web2;
    index index.html;

    location / {
        try_files $uri $uri/ =404;
    }

    location /api/ {
        resolver 127.0.0.11 valid=10s;
        set $nodered_upstream http://nodered:1880;
        proxy_pass $nodered_upstream;

        proxy_http_version 1.1;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $http_x_forwarded_proto;
        proxy_read_timeout 30s;
    }
}

server {
    listen 80 default_server;
    server_name _;
    return 404 "Unknown host\n";
}
```

![alt text](images/cau-hinh-nginx.png)

*Hình 1.6: Cấu hình nginx*


## Bước 1.6. Mã nguồn hai website 

Hai tệp HTML tĩnh tối giản và độc lập đều hiển thị đầy đủ Họ tên, MSSV, Lớp, Tên học phần:

- `sites/web1/index.html`: Website thứ nhất (`https://web1.anxper.id.vn`), giao diện tối giản tông xanh dương, hiển thị thông tin sinh viên 
- `sites/web2/index.html`: Website thứ hai (`https://web2.anxper.id.vn`), giao diện tối giản tông xanh ngọc độc lập, hiển thị thông tin sinh viên 

Đoạn hiển thị thông tin sinh viên trong cả hai website:

```html
<ul>
  <li><span>Họ và tên</span><strong>Nguyễn Văn An</strong></li>
  <li><span>Mã sinh viên</span><strong>K235480106002</strong></li>
  <li><span>Lớp</span><strong>K59KTP.K01</strong></li>
  <li><span>Học phần</span><strong>Phát triển ứng dụng trên nền Web</strong></li>
</ul>
```
![alt text](images/html-web1.png)
![alt text](images/html-web2.png)

*Hình 1.7: Cấu hình hiển thị 2 Web bài 1*

## Bước 1.7. Khởi chạy hệ thống

```bash
docker compose config -q 
docker compose up -d
docker compose ps
docker compose exec nginx nginx -t
docker compose logs cloudflared | grep -i "registered tunnel connection"
```

![alt text](images/khoi-chay.png)

*Hình 1.8: Khởi chạy hệ thống*

*Ảnh này cho thấy đã kết nối các dịch vụ thành công và khởi chạy thành công website triển khai tên miền qua cloudflared


## Bước 1.8. Kết quả trên tên miền thật

Mở trình duyệt chạy tên miền 2 website

![Website 1 trên tên miền thật](images/mien-web1.png)

![Website 2 trên tên miền thật](images/mien-web2.png)

*Hình 1.9: Hiển thị của 2 trang web trên trình duyệt*

## Tổng kết và bài học kinh nghiệm (Bài tập 1)

**Các lỗi kỹ thuật đã gặp và cách khắc phục**

| Lỗi gặp phải | Nguyên nhân | Cách khắc phục |
|---|---|---|
| `Cannot connect to the Docker daemon` trong WSL | Chưa bật `systemd` trong `/etc/wsl.conf` nên dịch vụ docker không chạy | Thêm `[boot] systemd=true`, chạy `wsl --shutdown`, mở lại và `sudo systemctl enable --now docker` |
| `permission denied` khi chạy `docker` | Tài khoản chưa thuộc nhóm `docker` | `sudo usermod -aG docker $USER` rồi đăng nhập lại |
| Node-RED báo lỗi ghi vào `/data` | Thư mục `nodered/data` không thuộc uid 1000 (người dùng trong container) | `sudo chown -R 1000:1000 nodered/data` rồi `docker compose restart nodered` |
| Cloudflare báo `Error 1033` hoặc 502 | Tunnel chưa kết nối, hoặc Service URL sai (phải là `http://nginx:80`, không phải `localhost`) | Xem `docker compose logs cloudflared`, sửa Service URL ở route |
| Mọi tên miền đều ra trang 404 | `server_name` không khớp tên miền công khai | Sửa `server_name`, chạy `nginx -t` và `nginx -s reload` |

**Kiến thức rút ra**

- Virtual host: một Nginx, một cổng 80 vẫn phục vụ độc lập nhiều website nhờ so khớp header `Host` với `server_name`.
- Cloudflare Tunnel là kết nối đi ra từ máy chủ, nên không cần IP công cộng hay mở cổng, và HTTPS do Cloudflare đảm nhiệm.
- Trong mạng Docker, các container gọi nhau bằng tên dịch vụ, không dùng `localhost`.
- Chỉ công khai những dịch vụ cần thiết: phpMyAdmin và Node-RED editor chỉ mở ở `127.0.0.1`.
- Bí mật (token, mật khẩu) để trong `.env` và đưa `.env` vào `.gitignore`.

---

# BÀI TẬP 2: Xây dựng và tích hợp dịch vụ API(Thực hiện kế thừa trên hạ tầng bài tập 1)

Bài tập 2 kế thừa toàn bộ hạ tầng của Bài tập 1 (cùng `docker-compose.yml`, cùng Cloudflare Tunnel, cùng Nginx), tạo thêm Virtual Host thứ ba cho `https://bai2.anxper.id.vn` (mã nguồn tại `sites/bai2/index.html`) 

## Bước 2.1. Thiết kế API

| Mục | Nội dung |
|---|---|
| Endpoint | `GET https://bai2.anxper.id.vn/api/dssv` |
| Tham số `min` | Số tiền tối thiểu, mặc định `0`. Phải là số không âm |
| Tham số `sort` | `desc` (mặc định) hoặc `asc`, sắp xếp theo tiền |
| Thành công | HTTP 200, `ok = 1` |
| Sai tham số | HTTP 400, `ok = 0` kèm thông báo lỗi |

**Thuật toán tự thiết kế** (lọc và tính tổng quỹ lớp): kiểm tra tham số `min` (mặc định `0`, phải là số không âm), lọc danh sách sinh viên có `money >= min`, sắp xếp giảm dần hoặc tăng dần theo `sort`, sau đó tính tổng số tiền `tong`.

## Bước 2.2. Xây dựng flow trong Node-RED

Flow gồm 3 node nối tiếp: **http in** (`GET /api/dssv`) → **function** → **http response**.

![Flow Node-RED](images/flow.png)

*Hình 2.1: Flow trên Node-RED*

Mã của function node (`nodered/function_dssv.js`):

```javascript
const DATA = [
  { name: "Nguyễn Văn An", money: 520 },
  { name: "Anna", money: 123 },
  { name: "Dammy", money: 456 },
  { name: "Bình", money: 300 },
  { name: "Chi", money: 456 },
  { name: "Hoa", money: 610 }
];

const q = (msg.req && msg.req.query) || {};
const minText = q.min === undefined ? "" : String(q.min).trim();
const min = minText === "" ? 0 : Number(minText);

if (!Number.isFinite(min) || min < 0) {
  msg.statusCode = 400;
  msg.payload = { ok: 0, msg: "min phải là số không âm", dssv: [] };
  return msg;
}

const dssv = DATA
  .filter(sv => sv.money >= min)
  .sort((a, b) => q.sort === "asc" ? a.money - b.money : b.money - a.money);

const tong = dssv.reduce((s, sv) => s + sv.money, 0);

msg.statusCode = 200;
msg.payload = {
  ok: 1,
  msg: "thành công",
  tong: tong,
  dssv: dssv
};
return msg;
```

![Function node](images/ma-funtion-node.png)

*Hình 2.2: Mã trong function node.*

## Bước 2.3. Kiểm thử API trực tiếp trên Node-RED

Kiểm tra endpoint mặc định

http://127.0.0.1:1880/api/dssv 


![Kiểm thử API ](images/api-thu.png)

*Hình 2.3: Kết quả kiểm thử trực tiếp trên Node-RED *

*Ảnh này cho thấy dữ liệu JSON đã phản hồi đúng và thành công

## Bước 2.4. Định tuyến API qua Nginx (reverse proxy) và thêm tên miền 

1. Trên Cloudflare, vào tunnel `btl-nguyenvanan` → **Routes → Add route → Published application**, thêm route 
   - **Subdomain:** `bai2`, **Domain:** `anxper.id.vn`, **Service type:** `HTTP`, **Service URL:** `nginx:80`
   - Kiểm tra mục **DNS → Records** của `anxper.id.vn` có bản ghi `CNAME` `bai2` trỏ về tunnel và bật **Proxied**.

![Thêm route](images/route-3.png)

2. Thêm khối `server` cho `bai2.anxper.id.vn` vào `nginx/conf.d/sites.conf`:

```nginx
server {
    listen 80;
    server_name bai2.anxper.id.vn;
    charset utf-8;

    root  /usr/share/nginx/sites/bai2;
    index index.html;

    location / {
        try_files $uri $uri/ =404;
    }

    location /api/ {
        resolver 127.0.0.11 valid=10s;
        set $nodered_upstream http://nodered:1880;
        proxy_pass $nodered_upstream;

        proxy_http_version 1.1;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $http_x_forwarded_proto;
        proxy_read_timeout 30s;
    }
}
```
![Nginx Web3](images/nginx-bai2.png)

Vì sao không gặp CORS và Mixed Content:

- **CORS**: trang web và API cùng nguồn (`https://bai2.anxper.id.vn`). Trình duyệt chỉ thấy một origin nên không cần header CORS; Nginx lo việc chuyển tiếp `/api/` sang Node-RED ở phía sau.
- **Mixed Content**: trang tải qua HTTPS và JavaScript gọi API bằng đường dẫn tương đối `/api/dssv`, nên request cũng đi qua HTTPS, không có lời gọi `http://...` nào từ trang HTTPS.

Nạp lại cấu hình sau khi chỉnh sửa:

```bash
docker compose exec nginx nginx -t && docker compose exec nginx nginx -s reload
```

## Bước 2.5. Tích hợp Frontend bằng `fetch`

Tạo tệp `sites/bai2/index.html` hiển thị thông tin sinh viên, bộ lọc `min`/`sort`, gọi API `/api/dssv` bằng `fetch` (cùng origin nên dùng đường dẫn tương đối) và hiển thị kết quả lên bảng bằng DOM (`textContent`):

```javascript
async function load() {
  const url = '/api/dssv?min=' + encodeURIComponent($('min').value) + '&sort=' + $('sort').value;
  $('err').hidden = true;
  try {
    const res = await fetch(url);
    const data = await res.json();
    if (!res.ok || data.ok !== 1) {
      $('err').textContent = data.msg || 'Lỗi API';
      $('err').hidden = false;
      $('tbl').hidden = true;
      $('summary').textContent = '';
      return;
    }
    $('summary').textContent = 'Số SV: ' + data.dssv.length + ' | Tổng tiền: ' + data.tong;
    const rows = $('rows');
    rows.replaceChildren();
    data.dssv.forEach((sv, i) => {
      const tr = document.createElement('tr');
      [i + 1, sv.name, sv.money].forEach(v => {
        const td = document.createElement('td');
        td.textContent = v;
        tr.appendChild(td);
      });
      rows.appendChild(tr);
    });
    $('tbl').hidden = false;
  } catch (e) {
    $('err').textContent = 'Không kết nối được tới API';
    $('err').hidden = false;
  }
}
$('go').addEventListener('click', load);
load();
```
![HTML bai2](images/html-bai2.png)

Giao diện hiển thị: thông tin sinh viên, bộ lọc số tiền tối thiểu và sắp xếp, số lượng và tổng tiền sau lọc cùng bảng danh sách sinh viên (`STT`, `Họ tên`, `Số tiền`). Dữ liệu được đưa vào trang bằng `textContent` (không dùng `innerHTML`).

## Bước 2.6. Kết quả trên tên miền thật

![Website Bài 2 hiển thị dữ liệu](images/hien-thi-bai2.png)

*Hình 2.4: Gọi API và hiển thị danh sách sinh viên.*

![Lọc và sắp xếp](images/sap-xep.png)

*Hình 2.5: Lọc `min = 300`, sắp xếp tăng dần.*


## Tổng kết và bài học kinh nghiệm (Bài tập 2)

**Các lỗi kỹ thuật đã gặp và cách khắc phục**

| Lỗi | Nguyên nhân | Cách khắc phục |
|---|---|---|
| Gọi `/api/dssv` bị 404 | Quên bấm **Deploy** sau khi import flow, hoặc đường dẫn `http in` không khớp | Bấm Deploy; kiểm tra URL của node `http in` là `/api/dssv` |
| Trình duyệt báo CORS hoặc Mixed Content khi thử gọi `http://IP:1880/...` từ trang HTTPS | Gọi API bằng địa chỉ tuyệt đối khác origin và khác giao thức | Dùng đường dẫn tương đối `/api/dssv` và để Nginx `proxy_pass` sang Node-RED |
| Tiếng Việt hiển thị sai (`Nguyá»…n`) | Thiếu khai báo UTF-8 | Thêm `charset utf-8;` trong Nginx, `<meta charset="utf-8">` trong HTML và `Content-Type: application/json; charset=utf-8` ở `http response` |
| Sửa HTML/JS xong vẫn thấy bản cũ | Cache của trình duyệt hoặc Cloudflare | Nhấn Ctrl+F5, hoặc thử cửa sổ ẩn danh |
| Phản hồi 200 nhưng trang không có dữ liệu | Function node không `return msg` hoặc `msg.payload` không phải JSON hợp lệ | Kiểm tra bằng `curl` trực tiếp vào cổng 1880 trước, rồi mới kiểm tra qua Nginx |

**Kiến thức rút ra**

- Reverse proxy giúp gom giao diện và API về một tên miền, tránh CORS và Mixed Content một cách tự nhiên thay vì phải "chữa" bằng header.
- Node-RED với bộ ba `http in` → `function` → `http response` đủ để dựng REST API nhanh; nên kiểm tra đầu vào và trả mã HTTP đúng (400 khi tham số sai).
- Kiểm thử theo từng lớp (Node-RED, rồi Nginx, rồi tên miền thật) giúp khoanh vùng lỗi nhanh hơn.

---
