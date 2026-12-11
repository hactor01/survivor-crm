# Survivor CRM: web uygulaması ve worker aynı imajı kullanır.
FROM node:22-bookworm-slim
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund --ignore-scripts
COPY . .
# Derleme sırasında veritabanına bağlanılmaz; adres yalnızca ayar dosyası okunabilsin diye verilir.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npx prisma generate \
 && DATABASE_URL=postgresql://build:build@localhost:5432/build npm run build
ENV NODE_ENV=production
EXPOSE 3000
CMD ["npm", "start"]
