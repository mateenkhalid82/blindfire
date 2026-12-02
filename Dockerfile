# Container for hosting (Hugging Face Spaces). The game has no dependencies, so this is just Node + the files.
FROM node:20-alpine
WORKDIR /app
COPY --chown=node:node . .
ENV PORT=7860
EXPOSE 7860
USER node
CMD ["node", "server.js"]
