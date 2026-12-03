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
