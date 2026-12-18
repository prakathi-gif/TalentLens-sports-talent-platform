# TalentLens frontend. Two steps ("multi-stage build"):
#   1. build the React app with Node
#   2. copy only the finished files into a small nginx web server image
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# The backend address is built INTO the JavaScript files, so it's set at build time.
ARG VITE_API_URL=http://localhost:5050
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

FROM nginx:1.29-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
