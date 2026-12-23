import { app } from './app.js'
const port = Number(process.env.PORT || 3000)
app.listen(port, process.env.HOST || '127.0.0.1', () =>
  console.log('Twiggy ready at http://localhost:' + port),
)
