const https = require('https');
const fs = require('fs');
const { execSync } = require('child_process');

const DEV_DIR = 'E:\\dev';

function download(url, dest, label) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    let received = 0;
    console.log(`[${label}] Downloading...`);

    function makeRequest(reqUrl) {
      https.get(reqUrl, { timeout: 60000 }, (res) => {
        // Handle redirects
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.destroy();
          makeRequest(res.headers.location);
          return;
        }
        if (res.statusCode !== 200) {
          res.destroy();
          reject(new Error(`${label}: HTTP ${res.statusCode}`));
          return;
        }
        const total = parseInt(res.headers['content-length'] || '0');
        res.pipe(file);
        res.on('data', (chunk) => {
          received += chunk.length;
          if (total > 0 && received % (10 * 1024 * 1024) < chunk.length) {
            console.log(`[${label}] ${Math.round(received / 1048576)}MB / ${Math.round(total / 1048576)}MB`);
          }
        });
        file.on('finish', () => {
          file.close();
          console.log(`[${label}] Download complete: ${Math.round(received / 1048576)}MB`);
          resolve();
        });
        file.on('error', (err) => {
          fs.unlink(dest, () => {});
          reject(err);
        });
      }).on('error', (err) => {
        fs.unlink(dest, () => {});
        reject(err);
      }).on('timeout', function() {
        this.destroy();
        reject(new Error(`${label}: timeout`));
      });
    }
    makeRequest(url);
  });
}

async function main() {
  // Ensure dev dir
  fs.mkdirSync(DEV_DIR, { recursive: true });

  // Download JDK (skip if already downloaded)
  const jdkZip = DEV_DIR + '\\jdk.zip';
  if (fs.existsSync(jdkZip) && fs.statSync(jdkZip).size > 100000000) {
    console.log('[JDK] Already downloaded, skipping');
  } else {
    const jdkUrl = 'https://download.bell-sw.com/java/17.0.13+12/bellsoft-jdk17.0.13+12-windows-amd64.zip';
    await download(jdkUrl, jdkZip, 'JDK');
  }

  // Download Maven from aliyun mirror
  const mvnUrl = 'https://maven.aliyun.com/repository/public/org/apache/maven/apache-maven/3.9.9/apache-maven-3.9.9-bin.zip';
  const mvnZip = DEV_DIR + '\\maven.zip';
  await download(mvnUrl, mvnZip, 'Maven');

  // Extract using PowerShell
  console.log('[JDK] Extracting...');
  execSync(`powershell -Command "Expand-Archive -Path '${jdkZip}' -DestinationPath '${DEV_DIR}' -Force"`, { stdio: 'inherit' });

  console.log('[Maven] Extracting...');
  execSync(`powershell -Command "Expand-Archive -Path '${mvnZip}' -DestinationPath '${DEV_DIR}' -Force"`, { stdio: 'inherit' });

  // Rename directories
  const jdkSrc = DEV_DIR + '\\jdk-17.0.13+12';
  const jdkDst = DEV_DIR + '\\jdk17';
  if (fs.existsSync(jdkSrc)) {
    fs.renameSync(jdkSrc, jdkDst);
  }

  const mvnSrc = DEV_DIR + '\\apache-maven-3.9.9';
  const mvnDst = DEV_DIR + '\\maven';
  if (fs.existsSync(mvnSrc)) {
    fs.renameSync(mvnSrc, mvnDst);
  }

  // Set environment variables (User scope)
  console.log('Setting environment variables...');
  execSync(`powershell -Command "[Environment]::SetEnvironmentVariable('JAVA_HOME', '${jdkDst}', 'User')"`, { stdio: 'inherit' });
  execSync(`powershell -Command "[Environment]::SetEnvironmentVariable('MAVEN_HOME', '${mvnDst}', 'User')"`, { stdio: 'inherit' });

  const currentPath = execSync('powershell -Command "[Environment]::GetEnvironmentVariable(\'Path\', \'User\')"').toString().trim();
  if (!currentPath.includes('jdk17\\bin')) {
    const newPath = currentPath + ';' + jdkDst + '\\bin;' + mvnDst + '\\bin';
    execSync(`powershell -Command "[Environment]::SetEnvironmentVariable('Path', '${newPath}', 'User')"`, { stdio: 'inherit' });
  }

  // Verify
  console.log('\n=== Verification ===');
  try {
    const javaVer = execSync(`"${jdkDst}\\bin\\java" -version 2>&1`).toString();
    console.log('Java:', javaVer.trim());
  } catch (e) {
    console.log('Java version check failed:', e.message);
  }
  try {
    const mvnVer = execSync(`"${mvnDst}\\bin\\mvn" -version 2>&1`).toString();
    console.log('Maven:', mvnVer.trim().split('\n').slice(0, 2).join('\n'));
  } catch (e) {
    console.log('Maven version check failed:', e.message);
  }

  console.log('\nINSTALL_DONE');
}

main().catch((err) => {
  console.error('Installation failed:', err.message);
  process.exit(1);
});
