FROM python:3.12-slim
WORKDIR /srv
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
EXPOSE 8000
# one worker: the in-process lock protects the JSON files
CMD ["gunicorn", "-w", "1", "--threads", "4", "-t", "300", "-b", "0.0.0.0:8000", "app.main:app"]
