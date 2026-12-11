
const path = require('path');
const app = require('./app')

require('dotenv').config({ path: path.resolve(__dirname, '.env') })
require('./src/config/env')
const PORT = process.env.PORT || 5000

app.listen(PORT,()=>{
  console.log("Jipange360 API running on http://localhost:"+ PORT)
})