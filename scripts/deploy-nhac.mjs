// "npm run deploy" không còn đưa app lên Worker nữa: app chạy trên Cloudflare Pages.
console.error(`
  App đang chạy trên Cloudflare Pages và tự cập nhật khi đẩy mã lên GitHub.
  Để cập nhật app, chạy:

      git add .
      git commit -m "Mo ta thay doi"
      git push

  Sau 1-2 phút xem kết quả ở Cloudflare > Workers & Pages > dự án Pages > Deployments.
  (Lệnh dự phòng đưa lên Worker cũ, không kèm tên miền: npm run deploy:worker)
`);
process.exit(1);
